using DevManagement.Application.Common;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Enums;
using DevManagement.Domain.Exceptions;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Projects;

public record ResourceDto(Guid Id, Guid ProjectId, string ProjectName, string Title, string? Description, string? Folder,
    string FileName, string ContentType, long Size, UserBrief UploadedBy, DateTime CreatedAt);

public record FileDownload(Stream Content, string FileName, string ContentType);

/// <summary>Resources of one project, or of every project the user is in when ProjectId is null.</summary>
public record GetResourcesQuery(Guid? ProjectId, string? Search) : IRequest<IReadOnlyList<ResourceDto>>;

public class GetResourcesHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetResourcesQuery, IReadOnlyList<ResourceDto>>
{
    public async Task<IReadOnlyList<ResourceDto>> Handle(GetResourcesQuery q, CancellationToken ct)
    {
        if (q.ProjectId is not null) await db.RequireMemberAsync(q.ProjectId.Value, current.UserId, ct);
        var myProjects = db.ProjectMembers.Where(m => m.UserId == current.UserId).Select(m => m.ProjectId);

        var query = db.ProjectResources.AsNoTracking()
            .Where(r => q.ProjectId == null ? myProjects.Contains(r.ProjectId) : r.ProjectId == q.ProjectId);
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = $"%{q.Search.Trim()}%".ToLowerInvariant();
            query = query.Where(r => EF.Functions.Like((r.Title).ToLower(), s) || EF.Functions.Like((r.FileName).ToLower(), s));
        }

        return await query.OrderByDescending(r => r.CreatedAt).Take(500)
            .Select(r => new ResourceDto(r.Id, r.ProjectId, db.Projects.Where(p => p.Id == r.ProjectId).Select(p => p.Name).First(),
                r.Title, r.Description, r.Folder, r.FileName, r.ContentType, r.Size,
                new UserBrief(r.UploadedById, r.UploadedBy!.FullName, r.UploadedBy.AvatarUrl, r.UploadedBy.Designation),
                r.CreatedAt))
            .ToListAsync(ct);
    }
}

public record UploadResourceCommand(Guid ProjectId, string? Title, string? Description, string? Folder,
    Stream Content, string FileName, string ContentType) : IRequest<Guid>;

public class UploadResourceHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage, IRealtimeNotifier realtime)
    : IRequestHandler<UploadResourceCommand, Guid>
{
    public async Task<Guid> Handle(UploadResourceCommand cmd, CancellationToken ct)
    {
        await db.RequireMemberAsync(cmd.ProjectId, current.UserId, ct);
        var file = await storage.SaveAsync(cmd.Content, cmd.FileName, cmd.ContentType, $"resources/{cmd.ProjectId}", ct);
        var resource = ProjectResource.Create(cmd.ProjectId, cmd.Title, cmd.Description, cmd.Folder, file.FileName,
            file.Path, file.ContentType, file.Size, current.UserId);
        db.ProjectResources.Add(resource);
        await db.SaveChangesAsync(ct);
        await realtime.ToProjectAsync(cmd.ProjectId, "resourceAdded", new { resource.Id, resource.Title });
        return resource.Id;
    }
}

public record DownloadResourceQuery(Guid Id) : IRequest<FileDownload>;

public class DownloadResourceHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage)
    : IRequestHandler<DownloadResourceQuery, FileDownload>
{
    public async Task<FileDownload> Handle(DownloadResourceQuery q, CancellationToken ct)
    {
        var r = await db.ProjectResources.AsNoTracking().FirstOrDefaultAsync(x => x.Id == q.Id, ct)
            ?? throw new NotFoundException("Resource");
        await db.RequireMemberAsync(r.ProjectId, current.UserId, ct);
        return new FileDownload(storage.OpenRead(r.StoredPath), r.FileName, r.ContentType);
    }
}

public record DeleteResourceCommand(Guid Id) : IRequest;

public class DeleteResourceHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<DeleteResourceCommand>
{
    public async Task Handle(DeleteResourceCommand cmd, CancellationToken ct)
    {
        var r = await db.ProjectResources.FirstOrDefaultAsync(x => x.Id == cmd.Id, ct) ?? throw new NotFoundException("Resource");
        var member = await db.RequireMemberAsync(r.ProjectId, current.UserId, ct);
        if (r.UploadedById != current.UserId && member.Role != ProjectRole.TeamLead)
            throw new ForbiddenException("Only the uploader or the team lead can delete this file.");
        r.MarkDeleted();
        await db.SaveChangesAsync(ct);
    }
}
