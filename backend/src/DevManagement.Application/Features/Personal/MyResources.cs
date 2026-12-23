using DevManagement.Application.Common;
using DevManagement.Application.Features.Projects;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Exceptions;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Personal;

// ============================ My resources ======================================
// Files only their owner can see. Project files everyone in the team can see are in Projects/Resources.cs.

public record MyResourceDto(Guid Id, string Title, string? Description, string? Folder, string FileName, string ContentType,
    long Size, DateTime CreatedAt);

public record GetMyResourcesQuery(string? Search) : IRequest<IReadOnlyList<MyResourceDto>>;

public class GetMyResourcesHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<GetMyResourcesQuery, IReadOnlyList<MyResourceDto>>
{
    public async Task<IReadOnlyList<MyResourceDto>> Handle(GetMyResourcesQuery q, CancellationToken ct)
    {
        var query = db.PersonalResources.AsNoTracking().Where(r => r.UserId == current.UserId);
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = $"%{q.Search.Trim()}%".ToLowerInvariant();
            query = query.Where(r => EF.Functions.Like(r.Title.ToLower(), s) || EF.Functions.Like(r.FileName.ToLower(), s));
        }
        return await query.OrderByDescending(r => r.CreatedAt).Take(500)
            .Select(r => new MyResourceDto(r.Id, r.Title, r.Description, r.Folder, r.FileName, r.ContentType, r.Size, r.CreatedAt))
            .ToListAsync(ct);
    }
}

public record UploadMyResourceCommand(string? Title, string? Description, string? Folder, Stream Content, string FileName,
    string ContentType) : IRequest<Guid>;

public class UploadMyResourceHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage) : IRequestHandler<UploadMyResourceCommand, Guid>
{
    public async Task<Guid> Handle(UploadMyResourceCommand cmd, CancellationToken ct)
    {
        var file = await storage.SaveAsync(cmd.Content, cmd.FileName, cmd.ContentType, $"my-resources/{current.UserId}", ct);
        var r = PersonalResource.Create(current.UserId, cmd.Title, cmd.Description, cmd.Folder, file.FileName, file.Path, file.ContentType, file.Size);
        db.PersonalResources.Add(r);
        await db.SaveChangesAsync(ct);
        return r.Id;
    }
}

public record DownloadMyResourceQuery(Guid Id) : IRequest<FileDownload>;

public class DownloadMyResourceHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage) : IRequestHandler<DownloadMyResourceQuery, FileDownload>
{
    public async Task<FileDownload> Handle(DownloadMyResourceQuery q, CancellationToken ct)
    {
        var r = await db.PersonalResources.AsNoTracking().FirstOrDefaultAsync(x => x.Id == q.Id, ct) ?? throw new NotFoundException("Resource");
        r.EnsureOwner(current.UserId);
        return new FileDownload(storage.OpenRead(r.StoredPath), r.FileName, r.ContentType);
    }
}

public record DeleteMyResourceCommand(Guid Id) : IRequest;

public class DeleteMyResourceHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<DeleteMyResourceCommand>
{
    public async Task Handle(DeleteMyResourceCommand cmd, CancellationToken ct)
    {
        var r = await db.PersonalResources.FirstOrDefaultAsync(x => x.Id == cmd.Id, ct) ?? throw new NotFoundException("Resource");
        r.EnsureOwner(current.UserId);
        r.MarkDeleted();
        await db.SaveChangesAsync(ct);
    }
}
