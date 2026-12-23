using DevManagement.Application.Common;
using DevManagement.Application.Features.Projects;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Personal;

// ============================ Calendar ======================================

public record CalendarEventDto(Guid Id, string Title, string? Description, DateTime StartAt, DateTime EndAt, bool AllDay,
    string Color, Guid? TaskId, bool IsCompleted);

/// <summary>The signed-in user's events, or (for a team lead, read-only) a team member's.</summary>
public record GetCalendarEventsQuery(DateTime From, DateTime To, Guid? UserId = null) : IRequest<IReadOnlyList<CalendarEventDto>>;

public class GetCalendarEventsHandler(IAppDbContext db, ICurrentUser current)
    : IRequestHandler<GetCalendarEventsQuery, IReadOnlyList<CalendarEventDto>>
{
    public async Task<IReadOnlyList<CalendarEventDto>> Handle(GetCalendarEventsQuery q, CancellationToken ct)
    {
        var userId = q.UserId ?? current.UserId;
        await db.RequireTeamMemberAsync(current.UserId, userId, ct);
        return await db.CalendarEvents.AsNoTracking()
            .Where(e => e.UserId == userId && e.StartAt < q.To && e.EndAt > q.From)
            .OrderBy(e => e.StartAt)
            .Select(e => new CalendarEventDto(e.Id, e.Title, e.Description, e.StartAt, e.EndAt, e.AllDay, e.Color, e.TaskId, e.IsCompleted))
            .ToListAsync(ct);
    }
}

public record SaveCalendarEventCommand(Guid? Id, string Title, string? Description, DateTime StartAt, DateTime EndAt,
    bool AllDay, string? Color, Guid? TaskId, bool IsCompleted) : IRequest<Guid>;

public class SaveCalendarEventValidator : AbstractValidator<SaveCalendarEventCommand>
{
    public SaveCalendarEventValidator()
    {
        RuleFor(x => x.Title).NotEmpty().WithMessage("Title is required.").MaximumLength(200);
        RuleFor(x => x.EndAt).GreaterThan(x => x.StartAt).WithMessage("End time must be after start time.");
    }
}

public class SaveCalendarEventHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<SaveCalendarEventCommand, Guid>
{
    public async Task<Guid> Handle(SaveCalendarEventCommand cmd, CancellationToken ct)
    {
        CalendarEvent e;
        if (cmd.Id is null)
        {
            e = CalendarEvent.Create(current.UserId, cmd.Title, cmd.Description, cmd.StartAt, cmd.EndAt, cmd.AllDay, cmd.Color, cmd.TaskId);
            db.CalendarEvents.Add(e);
        }
        else
        {
            e = await db.CalendarEvents.FirstOrDefaultAsync(x => x.Id == cmd.Id, ct) ?? throw new NotFoundException("Calendar event");
            e.EnsureOwner(current.UserId);
            e.Update(cmd.Title, cmd.Description, cmd.StartAt, cmd.EndAt, cmd.AllDay, cmd.Color, cmd.TaskId, cmd.IsCompleted);
        }
        await db.SaveChangesAsync(ct);
        return e.Id;
    }
}

public record DeleteCalendarEventCommand(Guid Id) : IRequest;

public class DeleteCalendarEventHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<DeleteCalendarEventCommand>
{
    public async Task Handle(DeleteCalendarEventCommand cmd, CancellationToken ct)
    {
        var e = await db.CalendarEvents.FirstOrDefaultAsync(x => x.Id == cmd.Id, ct) ?? throw new NotFoundException("Calendar event");
        e.EnsureOwner(current.UserId);
        db.CalendarEvents.Remove(e);
        await db.SaveChangesAsync(ct);
    }
}

// ============================== Notes =======================================

public record NoteDto(Guid Id, string? Title, string? Content, string Color, bool IsPinned, bool HasAudio,
    int? AudioDurationSeconds, string? AudioContentType, DateTime CreatedAt, DateTime? UpdatedAt);

public record GetNotesQuery(string? Search) : IRequest<IReadOnlyList<NoteDto>>;

public class GetNotesHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetNotesQuery, IReadOnlyList<NoteDto>>
{
    public async Task<IReadOnlyList<NoteDto>> Handle(GetNotesQuery q, CancellationToken ct)
    {
        var query = db.Notes.AsNoTracking().Where(n => n.UserId == current.UserId);
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = $"%{q.Search.Trim()}%".ToLowerInvariant();
            query = query.Where(n => EF.Functions.Like((n.Title ?? "").ToLower(), s) || EF.Functions.Like((n.Content ?? "").ToLower(), s));
        }
        return await query.OrderByDescending(n => n.IsPinned).ThenByDescending(n => n.UpdatedAt ?? n.CreatedAt)
            .Select(n => new NoteDto(n.Id, n.Title, n.Content, n.Color, n.IsPinned, n.AudioPath != null, n.AudioDurationSeconds,
                n.AudioContentType, n.CreatedAt, n.UpdatedAt))
            .ToListAsync(ct);
    }
}

public record SaveNoteCommand(Guid? Id, string? Title, string? Content, string? Color, bool IsPinned) : IRequest<Guid>;

public class SaveNoteValidator : AbstractValidator<SaveNoteCommand>
{
    public SaveNoteValidator()
    {
        RuleFor(x => x.Title).MaximumLength(200);
        RuleFor(x => x.Content).MaximumLength(20000);
    }
}

public class SaveNoteHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<SaveNoteCommand, Guid>
{
    public async Task<Guid> Handle(SaveNoteCommand cmd, CancellationToken ct)
    {
        Note note;
        if (cmd.Id is null)
        {
            note = Note.Create(current.UserId, cmd.Title, cmd.Content, cmd.Color, cmd.IsPinned);
            db.Notes.Add(note);
        }
        else
        {
            note = await db.Notes.FirstOrDefaultAsync(n => n.Id == cmd.Id, ct) ?? throw new NotFoundException("Note");
            note.EnsureOwner(current.UserId);
            note.Update(cmd.Title, cmd.Content, cmd.Color, cmd.IsPinned);
        }
        await db.SaveChangesAsync(ct);
        return note.Id;
    }
}

public record DeleteNoteCommand(Guid Id) : IRequest;

public class DeleteNoteHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<DeleteNoteCommand>
{
    public async Task Handle(DeleteNoteCommand cmd, CancellationToken ct)
    {
        var note = await db.Notes.FirstOrDefaultAsync(n => n.Id == cmd.Id, ct) ?? throw new NotFoundException("Note");
        note.EnsureOwner(current.UserId);
        note.MarkDeleted();
        await db.SaveChangesAsync(ct);
    }
}

public record UploadNoteAudioCommand(Guid NoteId, Stream Content, string ContentType, int? DurationSeconds) : IRequest;

public class UploadNoteAudioHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage) : IRequestHandler<UploadNoteAudioCommand>
{
    public async Task Handle(UploadNoteAudioCommand cmd, CancellationToken ct)
    {
        var note = await db.Notes.FirstOrDefaultAsync(n => n.Id == cmd.NoteId, ct) ?? throw new NotFoundException("Note");
        note.EnsureOwner(current.UserId);
        var ext = cmd.ContentType.Contains("ogg") ? "ogg" : cmd.ContentType.Contains("mp4") ? "m4a" : "webm";
        var file = await storage.SaveAsync(cmd.Content, $"recording.{ext}", cmd.ContentType, $"notes/{current.UserId}", ct);
        var old = note.AudioPath;
        note.SetAudio(file.Path, file.ContentType, cmd.DurationSeconds);
        await db.SaveChangesAsync(ct);
        if (old is not null) storage.Delete(old);
    }
}

public record GetNoteAudioQuery(Guid NoteId) : IRequest<FileDownload>;

public class GetNoteAudioHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage) : IRequestHandler<GetNoteAudioQuery, FileDownload>
{
    public async Task<FileDownload> Handle(GetNoteAudioQuery q, CancellationToken ct)
    {
        var note = await db.Notes.AsNoTracking().FirstOrDefaultAsync(n => n.Id == q.NoteId && n.UserId == current.UserId, ct);
        if (note?.AudioPath is null) throw new NotFoundException("Recording");
        return new FileDownload(storage.OpenRead(note.AudioPath), "recording", note.AudioContentType ?? "audio/webm");
    }
}

public record DeleteNoteAudioCommand(Guid NoteId) : IRequest;

public class DeleteNoteAudioHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage) : IRequestHandler<DeleteNoteAudioCommand>
{
    public async Task Handle(DeleteNoteAudioCommand cmd, CancellationToken ct)
    {
        var note = await db.Notes.FirstOrDefaultAsync(n => n.Id == cmd.NoteId, ct) ?? throw new NotFoundException("Note");
        note.EnsureOwner(current.UserId);
        var old = note.AudioPath;
        note.RemoveAudio();
        await db.SaveChangesAsync(ct);
        if (old is not null) storage.Delete(old);
    }
}

// =========================== Notifications ==================================

public record NotificationDto(Guid Id, string Title, string Message, NotificationType Type, string? Link, bool IsRead, DateTime CreatedAt);

public record GetNotificationsQuery(bool UnreadOnly = false) : IRequest<IReadOnlyList<NotificationDto>>;

public class GetNotificationsHandler(IAppDbContext db, ICurrentUser current)
    : IRequestHandler<GetNotificationsQuery, IReadOnlyList<NotificationDto>>
{
    public async Task<IReadOnlyList<NotificationDto>> Handle(GetNotificationsQuery q, CancellationToken ct) =>
        await db.Notifications.AsNoTracking()
            .Where(n => n.UserId == current.UserId && (!q.UnreadOnly || !n.IsRead))
            .OrderByDescending(n => n.CreatedAt).Take(50)
            .Select(n => new NotificationDto(n.Id, n.Title, n.Message, n.Type, n.Link, n.IsRead, n.CreatedAt))
            .ToListAsync(ct);
}

/// <summary>Marks one notification read, or all of them when Id is null.</summary>
public record MarkNotificationsReadCommand(Guid? Id) : IRequest;

public class MarkNotificationsReadHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<MarkNotificationsReadCommand>
{
    public async Task Handle(MarkNotificationsReadCommand cmd, CancellationToken ct)
    {
        var items = await db.Notifications
            .Where(n => n.UserId == current.UserId && !n.IsRead && (cmd.Id == null || n.Id == cmd.Id))
            .ToListAsync(ct);
        items.ForEach(n => n.MarkRead());
        await db.SaveChangesAsync(ct);
    }
}
