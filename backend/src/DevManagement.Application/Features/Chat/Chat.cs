using DevManagement.Application.Common;
using DevManagement.Application.Features.Projects;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Chat;

// ---- DTOs ------------------------------------------------------------------

public record ConversationDto(Guid Id, ConversationType Type, string Name, string? AvatarUrl, Guid? OtherUserId,
    string? LastMessage, DateTime LastMessageAt, int UnreadCount, int MemberCount, bool IsAdmin);

public record ConversationMemberDto(Guid UserId, string FullName, string? AvatarUrl, string? Designation, bool IsAdmin);

public record ConversationDetailDto(ConversationDto Summary, IReadOnlyList<ConversationMemberDto> Members);

public record MessageDto(Guid Id, Guid ConversationId, UserBrief Sender, string? Content, string? AttachmentName,
    string? AttachmentContentType, long? AttachmentSize, DateTime CreatedAt);

internal static class ChatHelper
{
    public static async Task<Conversation> LoadAsMemberAsync(this IAppDbContext db, Guid conversationId, Guid userId, CancellationToken ct)
    {
        var c = await db.Conversations.Include(x => x.Members).FirstOrDefaultAsync(x => x.Id == conversationId, ct)
            ?? throw new NotFoundException("Conversation");
        if (!c.HasMember(userId)) throw new NotFoundException("Conversation");
        return c;
    }

    public static IQueryable<ConversationDto> ToDtos(this IQueryable<Conversation> q, IAppDbContext db, Guid me) =>
        q.Select(c => new
            {
                c,
                Other = c.Type == ConversationType.Direct ? c.Members.Where(m => m.UserId != me).Select(m => m.User).FirstOrDefault() : null,
                Mine = c.Members.First(m => m.UserId == me),
                Last = db.Messages.Where(m => m.ConversationId == c.Id).OrderByDescending(m => m.CreatedAt)
                    .Select(m => m.Content ?? ("📎 " + m.AttachmentName)).FirstOrDefault()
            })
            .Select(x => new ConversationDto(x.c.Id, x.c.Type,
                x.Other != null ? x.Other.FullName : x.c.Name ?? "Group",
                x.Other != null ? x.Other.AvatarUrl : null,
                x.Other != null ? x.Other.Id : null,
                x.Last, x.c.LastMessageAt,
                db.Messages.Count(m => m.ConversationId == x.c.Id && m.SenderId != me && (x.Mine.LastReadAt == null || m.CreatedAt > x.Mine.LastReadAt)),
                x.c.Members.Count, x.Mine.IsAdmin));

    public static MessageDto ToDto(this Message m, User sender) =>
        new(m.Id, m.ConversationId, new UserBrief(sender.Id, sender.FullName, sender.AvatarUrl, sender.Designation),
            m.Content, m.AttachmentName, m.AttachmentContentType, m.AttachmentSize, m.CreatedAt);
}

// ---- Queries ---------------------------------------------------------------

public record GetConversationsQuery : IRequest<IReadOnlyList<ConversationDto>>;

public class GetConversationsHandler(IAppDbContext db, ICurrentUser current)
    : IRequestHandler<GetConversationsQuery, IReadOnlyList<ConversationDto>>
{
    public async Task<IReadOnlyList<ConversationDto>> Handle(GetConversationsQuery q, CancellationToken ct) =>
        await db.Conversations.AsNoTracking().Where(c => c.Members.Any(m => m.UserId == current.UserId))
            .OrderByDescending(c => c.LastMessageAt).ToDtos(db, current.UserId).ToListAsync(ct);
}

public record GetConversationQuery(Guid Id) : IRequest<ConversationDetailDto>;

public class GetConversationHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetConversationQuery, ConversationDetailDto>
{
    public async Task<ConversationDetailDto> Handle(GetConversationQuery q, CancellationToken ct)
    {
        var summary = await db.Conversations.AsNoTracking()
            .Where(c => c.Id == q.Id && c.Members.Any(m => m.UserId == current.UserId))
            .ToDtos(db, current.UserId).FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Conversation");
        var members = await db.ConversationMembers.AsNoTracking().Where(m => m.ConversationId == q.Id)
            .OrderByDescending(m => m.IsAdmin).ThenBy(m => m.User!.FullName)
            .Select(m => new ConversationMemberDto(m.UserId, m.User!.FullName, m.User.AvatarUrl, m.User.Designation, m.IsAdmin))
            .ToListAsync(ct);
        return new ConversationDetailDto(summary, members);
    }
}

/// <summary>Newest first, 50 at a time. Pass the oldest CreatedAt you have to load older messages.</summary>
public record GetMessagesQuery(Guid ConversationId, DateTime? Before, int Take = 50) : IRequest<IReadOnlyList<MessageDto>>;

public class GetMessagesHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetMessagesQuery, IReadOnlyList<MessageDto>>
{
    public async Task<IReadOnlyList<MessageDto>> Handle(GetMessagesQuery q, CancellationToken ct)
    {
        var isMember = await db.ConversationMembers.AnyAsync(m => m.ConversationId == q.ConversationId && m.UserId == current.UserId, ct);
        if (!isMember) throw new NotFoundException("Conversation");

        var query = db.Messages.AsNoTracking().Where(m => m.ConversationId == q.ConversationId);
        if (q.Before is not null) query = query.Where(m => m.CreatedAt < q.Before);
        var items = await query.OrderByDescending(m => m.CreatedAt).Take(Math.Clamp(q.Take, 1, 100))
            .Select(m => new MessageDto(m.Id, m.ConversationId,
                new UserBrief(m.Sender!.Id, m.Sender.FullName, m.Sender.AvatarUrl, m.Sender.Designation),
                m.Content, m.AttachmentName, m.AttachmentContentType, m.AttachmentSize, m.CreatedAt))
            .ToListAsync(ct);
        items.Reverse(); // oldest first for display
        return items;
    }
}

// ---- Commands --------------------------------------------------------------

public record StartDirectChatCommand(Guid UserId) : IRequest<Guid>;

public class StartDirectChatHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<StartDirectChatCommand, Guid>
{
    public async Task<Guid> Handle(StartDirectChatCommand cmd, CancellationToken ct)
    {
        var key = Conversation.MakeDirectKey(current.UserId, cmd.UserId);
        var existing = await db.Conversations.Where(c => c.DirectKey == key).Select(c => (Guid?)c.Id).FirstOrDefaultAsync(ct);
        if (existing is not null) return existing.Value;

        if (!await db.Users.AnyAsync(u => u.Id == cmd.UserId && u.IsActive, ct)) throw new NotFoundException("User");
        var conversation = Conversation.CreateDirect(current.UserId, cmd.UserId);
        db.Conversations.Add(conversation);
        try
        {
            await db.SaveChangesAsync(ct);
            return conversation.Id;
        }
        catch (DbUpdateException)
        {
            // The other person opened the same chat at the same moment; the unique index kept one. Use it.
            return await db.Conversations.Where(c => c.DirectKey == key).Select(c => c.Id).FirstAsync(ct);
        }
    }
}

public record CreateGroupCommand(string Name, List<Guid> MemberIds) : IRequest<Guid>;

public class CreateGroupValidator : AbstractValidator<CreateGroupCommand>
{
    public CreateGroupValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Group name is required.").MaximumLength(100);
        RuleFor(x => x.MemberIds).NotEmpty().WithMessage("Add at least one member.");
    }
}

public class CreateGroupHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime) : IRequestHandler<CreateGroupCommand, Guid>
{
    public async Task<Guid> Handle(CreateGroupCommand cmd, CancellationToken ct)
    {
        var ids = cmd.MemberIds.Distinct().ToList();
        if (await db.Users.CountAsync(u => ids.Contains(u.Id), ct) != ids.Count) throw new DomainException("One of the selected users does not exist.");
        var group = Conversation.CreateGroup(cmd.Name, current.UserId, ids);
        db.Conversations.Add(group);
        await db.SaveChangesAsync(ct);
        await realtime.ToUsersAsync(group.Members.Select(m => m.UserId), "conversationsChanged", new { group.Id });
        return group.Id;
    }
}

public record UpdateGroupMembersCommand(Guid ConversationId, List<Guid> Add, List<Guid> Remove, string? Name) : IRequest;

public class UpdateGroupMembersHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime) : IRequestHandler<UpdateGroupMembersCommand>
{
    public async Task Handle(UpdateGroupMembersCommand cmd, CancellationToken ct)
    {
        var c = await db.LoadAsMemberAsync(cmd.ConversationId, current.UserId, ct);
        var before = c.Members.Select(m => m.UserId).ToList();
        if (!string.IsNullOrWhiteSpace(cmd.Name) && cmd.Name != c.Name) c.Rename(cmd.Name, current.UserId);
        if (cmd.Add.Count > 0) c.AddMembers(cmd.Add, current.UserId);
        foreach (var id in cmd.Remove) c.RemoveMember(id, current.UserId);
        await db.SaveChangesAsync(ct);
        await realtime.ToUsersAsync(before.Union(c.Members.Select(m => m.UserId)), "conversationsChanged", new { c.Id });
    }
}

public record SendMessageCommand(Guid ConversationId, string? Content, Stream? File, string? FileName, string? ContentType)
    : IRequest<MessageDto>;

public class SendMessageValidator : AbstractValidator<SendMessageCommand>
{
    public SendMessageValidator()
    {
        RuleFor(x => x.Content).MaximumLength(8000);
        RuleFor(x => x).Must(x => !string.IsNullOrWhiteSpace(x.Content) || x.File is not null)
            .WithName("content").WithMessage("Write a message or attach a file.");
    }
}

public class SendMessageHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage, IRealtimeNotifier realtime)
    : IRequestHandler<SendMessageCommand, MessageDto>
{
    public async Task<MessageDto> Handle(SendMessageCommand cmd, CancellationToken ct)
    {
        var c = await db.LoadAsMemberAsync(cmd.ConversationId, current.UserId, ct);

        StoredFile? file = null;
        if (cmd.File is not null)
            file = await storage.SaveAsync(cmd.File, cmd.FileName ?? "file", cmd.ContentType ?? "application/octet-stream", $"chat/{c.Id}", ct);

        var message = Message.Create(c.Id, current.UserId, cmd.Content, file?.FileName, file?.Path, file?.ContentType, file?.Size);
        db.Messages.Add(message);
        c.MessageSent();
        c.Members.First(m => m.UserId == current.UserId).MarkRead();
        await db.SaveChangesAsync(ct);

        var sender = await db.Users.AsNoTracking().FirstAsync(u => u.Id == current.UserId, ct);
        var dto = message.ToDto(sender);
        await realtime.ToUsersAsync(c.Members.Select(m => m.UserId), "message", dto);
        return dto;
    }
}

public record MarkConversationReadCommand(Guid ConversationId) : IRequest;

public class MarkConversationReadHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<MarkConversationReadCommand>
{
    public async Task Handle(MarkConversationReadCommand cmd, CancellationToken ct)
    {
        var member = await db.ConversationMembers
            .FirstOrDefaultAsync(m => m.ConversationId == cmd.ConversationId && m.UserId == current.UserId, ct)
            ?? throw new NotFoundException("Conversation");
        member.MarkRead();
        await db.SaveChangesAsync(ct);
    }
}

public record DeleteMessageCommand(Guid MessageId) : IRequest;

public class DeleteMessageHandler(IAppDbContext db, ICurrentUser current, IRealtimeNotifier realtime) : IRequestHandler<DeleteMessageCommand>
{
    public async Task Handle(DeleteMessageCommand cmd, CancellationToken ct)
    {
        var m = await db.Messages.FirstOrDefaultAsync(x => x.Id == cmd.MessageId, ct) ?? throw new NotFoundException("Message");
        m.Delete(current.UserId);
        await db.SaveChangesAsync(ct);
        var members = await db.ConversationMembers.Where(x => x.ConversationId == m.ConversationId).Select(x => x.UserId).ToListAsync(ct);
        await realtime.ToUsersAsync(members, "messageDeleted", new { m.Id, m.ConversationId });
    }
}

public record DownloadMessageFileQuery(Guid MessageId) : IRequest<FileDownload>;

public class DownloadMessageFileHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage)
    : IRequestHandler<DownloadMessageFileQuery, FileDownload>
{
    public async Task<FileDownload> Handle(DownloadMessageFileQuery q, CancellationToken ct)
    {
        var m = await db.Messages.AsNoTracking().FirstOrDefaultAsync(x => x.Id == q.MessageId, ct);
        if (m?.AttachmentPath is null) throw new NotFoundException("File");
        var isMember = await db.ConversationMembers.AnyAsync(x => x.ConversationId == m.ConversationId && x.UserId == current.UserId, ct);
        if (!isMember) throw new NotFoundException("File");
        return new FileDownload(storage.OpenRead(m.AttachmentPath), m.AttachmentName!, m.AttachmentContentType ?? "application/octet-stream");
    }
}
