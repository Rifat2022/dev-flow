using DevManagement.Application.Common;
using DevManagement.Domain.Authorization;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Exceptions;
using FluentValidation;
using MediatR;
using Microsoft.EntityFrameworkCore;

namespace DevManagement.Application.Features.Admin;

// ---- DTOs ------------------------------------------------------------------

public record RoleDto(Guid Id, string Name, string? Description, bool IsSystem, int UserCount, IReadOnlyList<string> Permissions);

public record UserListItemDto(Guid Id, string FullName, string? Email, string? PhoneNumber, string? Designation,
    string? AvatarUrl, bool IsActive, DateTime? LastLoginAt, IReadOnlyList<string> Roles);

public record UserAccessDto(Guid UserId, string FullName, IReadOnlyList<Guid> RoleIds, IReadOnlyList<string> ExtraPermissions,
    IReadOnlyList<string> EffectivePermissions);

// ---- Permissions catalog ---------------------------------------------------

public record GetPermissionCatalogQuery : IRequest<IReadOnlyList<PermissionInfo>>;

public class GetPermissionCatalogHandler : IRequestHandler<GetPermissionCatalogQuery, IReadOnlyList<PermissionInfo>>
{
    public Task<IReadOnlyList<PermissionInfo>> Handle(GetPermissionCatalogQuery q, CancellationToken ct) =>
        Task.FromResult(Permissions.All);
}

// ---- Roles -----------------------------------------------------------------

public record GetRolesQuery : IRequest<IReadOnlyList<RoleDto>>;

public class GetRolesHandler(IAppDbContext db) : IRequestHandler<GetRolesQuery, IReadOnlyList<RoleDto>>
{
    public async Task<IReadOnlyList<RoleDto>> Handle(GetRolesQuery q, CancellationToken ct) =>
        await db.Roles.AsNoTracking().OrderByDescending(r => r.IsSystem).ThenBy(r => r.Name)
            .Select(r => new RoleDto(r.Id, r.Name, r.Description, r.IsSystem,
                db.Users.Count(u => u.Roles.Any(ur => ur.RoleId == r.Id)),
                r.Permissions.Select(p => p.PermissionKey).ToList()))
            .ToListAsync(ct);
}

public record SaveRoleCommand(Guid? Id, string Name, string? Description, List<string> Permissions) : IRequest<Guid>;

public class SaveRoleValidator : AbstractValidator<SaveRoleCommand>
{
    public SaveRoleValidator()
    {
        RuleFor(x => x.Name).NotEmpty().WithMessage("Role name is required.").MaximumLength(60);
        RuleFor(x => x.Permissions).NotNull();
    }
}

public class SaveRoleHandler(IAppDbContext db, IPermissionService permissionService) : IRequestHandler<SaveRoleCommand, Guid>
{
    public async Task<Guid> Handle(SaveRoleCommand cmd, CancellationToken ct)
    {
        var name = cmd.Name.Trim();
        if (await db.Roles.AnyAsync(r => r.Name.ToLower() == name.ToLower() && r.Id != cmd.Id, ct))
            throw new ConflictException($"A role named '{name}' already exists.");

        Role role;
        if (cmd.Id is null)
        {
            role = Role.Create(name, cmd.Description, cmd.Permissions);
            db.Roles.Add(role);
        }
        else
        {
            role = await db.Roles.Include(r => r.Permissions).FirstOrDefaultAsync(r => r.Id == cmd.Id, ct)
                ?? throw new NotFoundException("Role");
            if (role.Name == SystemRoles.SuperAdmin && cmd.Permissions.Count < Permissions.All.Count)
                throw new DomainException("Super Admin always keeps every permission.");
            role.Update(name, cmd.Description);
            role.SetPermissions(cmd.Permissions);
        }

        await db.SaveChangesAsync(ct);
        permissionService.InvalidateAll();
        return role.Id;
    }
}

public record DeleteRoleCommand(Guid Id) : IRequest;

public class DeleteRoleHandler(IAppDbContext db, IPermissionService permissionService) : IRequestHandler<DeleteRoleCommand>
{
    public async Task Handle(DeleteRoleCommand cmd, CancellationToken ct)
    {
        var role = await db.Roles.FirstOrDefaultAsync(r => r.Id == cmd.Id, ct) ?? throw new NotFoundException("Role");
        role.EnsureCanDelete();
        if (await db.Users.AnyAsync(u => u.Roles.Any(r => r.RoleId == cmd.Id), ct))
            throw new DomainException("This role is assigned to users. Remove it from them first.");
        db.Roles.Remove(role);
        await db.SaveChangesAsync(ct);
        permissionService.InvalidateAll();
    }
}

// ---- Users -----------------------------------------------------------------

public record GetUsersQuery(string? Search, int Page = 1, int PageSize = 20) : IRequest<PagedResult<UserListItemDto>>;

public class GetUsersHandler(IAppDbContext db) : IRequestHandler<GetUsersQuery, PagedResult<UserListItemDto>>
{
    public async Task<PagedResult<UserListItemDto>> Handle(GetUsersQuery q, CancellationToken ct)
    {
        var query = db.Users.AsNoTracking();
        if (!string.IsNullOrWhiteSpace(q.Search))
        {
            var s = $"%{q.Search.Trim()}%".ToLowerInvariant();
            query = query.Where(u => EF.Functions.Like((u.FullName).ToLower(), s) || EF.Functions.Like((u.Email ?? "").ToLower(), s)
                                     || EF.Functions.Like((u.PhoneNumber ?? "").ToLower(), s));
        }

        var pageSize = Math.Clamp(q.PageSize, 1, 100);
        var page = Math.Max(1, q.Page);
        var total = await query.CountAsync(ct);
        var items = await query.OrderBy(u => u.FullName).Skip((page - 1) * pageSize).Take(pageSize)
            .Select(u => new UserListItemDto(u.Id, u.FullName, u.Email, u.PhoneNumber, u.Designation, u.AvatarUrl,
                u.IsActive, u.LastLoginAt, u.Roles.Select(r => r.Role!.Name).ToList()))
            .ToListAsync(ct);
        return new PagedResult<UserListItemDto>(items, total, page, pageSize);
    }
}

/// <summary>Light user search for pickers (add member, start chat). Any signed-in user can use it.</summary>
public record SearchUsersQuery(string? Term) : IRequest<IReadOnlyList<UserBrief>>;

public class SearchUsersHandler(IAppDbContext db) : IRequestHandler<SearchUsersQuery, IReadOnlyList<UserBrief>>
{
    public async Task<IReadOnlyList<UserBrief>> Handle(SearchUsersQuery q, CancellationToken ct)
    {
        var query = db.Users.AsNoTracking().Where(u => u.IsActive);
        if (!string.IsNullOrWhiteSpace(q.Term))
        {
            var s = $"%{q.Term.Trim()}%".ToLowerInvariant();
            query = query.Where(u => EF.Functions.Like((u.FullName).ToLower(), s) || EF.Functions.Like((u.Email ?? "").ToLower(), s)
                                     || EF.Functions.Like((u.PhoneNumber ?? "").ToLower(), s));
        }
        return await query.OrderBy(u => u.FullName).Take(20)
            .Select(u => new UserBrief(u.Id, u.FullName, u.AvatarUrl, u.Designation)).ToListAsync(ct);
    }
}

public record GetUserAccessQuery(Guid UserId) : IRequest<UserAccessDto>;

public class GetUserAccessHandler(IAppDbContext db, IPermissionService permissions)
    : IRequestHandler<GetUserAccessQuery, UserAccessDto>
{
    public async Task<UserAccessDto> Handle(GetUserAccessQuery q, CancellationToken ct)
    {
        var user = await db.Users.AsNoTracking().Include(u => u.Roles).Include(u => u.ExtraPermissions)
            .FirstOrDefaultAsync(u => u.Id == q.UserId, ct) ?? throw new NotFoundException("User");
        var effective = await permissions.GetPermissionsAsync(user.Id, ct);
        return new UserAccessDto(user.Id, user.FullName, user.Roles.Select(r => r.RoleId).ToList(),
            user.ExtraPermissions.Select(p => p.PermissionKey).ToList(), effective.OrderBy(p => p).ToList());
    }
}

public record SetUserAccessCommand(Guid UserId, List<Guid> RoleIds, List<string> ExtraPermissions) : IRequest;

public class SetUserAccessHandler(IAppDbContext db, IPermissionService permissions, ICurrentUser current)
    : IRequestHandler<SetUserAccessCommand>
{
    public async Task Handle(SetUserAccessCommand cmd, CancellationToken ct)
    {
        var user = await db.Users.Include(u => u.Roles).Include(u => u.ExtraPermissions)
            .FirstOrDefaultAsync(u => u.Id == cmd.UserId, ct) ?? throw new NotFoundException("User");

        var validRoles = await db.Roles.Where(r => cmd.RoleIds.Contains(r.Id)).Select(r => new { r.Id, r.Name }).ToListAsync(ct);
        if (validRoles.Count != cmd.RoleIds.Distinct().Count()) throw new DomainException("One of the roles does not exist.");

        var superAdminId = await db.Roles.Where(r => r.Name == SystemRoles.SuperAdmin).Select(r => r.Id).FirstAsync(ct);
        var losesSuperAdmin = user.Roles.Any(r => r.RoleId == superAdminId) && !cmd.RoleIds.Contains(superAdminId);
        if (losesSuperAdmin)
        {
            if (user.Id == current.UserId) throw new DomainException("You cannot remove Super Admin from yourself.");
            var admins = await db.Users.CountAsync(u => u.Roles.Any(r => r.RoleId == superAdminId), ct);
            if (admins <= 1) throw new DomainException("At least one Super Admin must remain.");
        }

        user.SetRoles(cmd.RoleIds);
        user.SetExtraPermissions(cmd.ExtraPermissions);
        await db.SaveChangesAsync(ct);
        permissions.Invalidate(user.Id);
    }
}

public record SetUserActiveCommand(Guid UserId, bool IsActive) : IRequest;

public class SetUserActiveHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<SetUserActiveCommand>
{
    public async Task Handle(SetUserActiveCommand cmd, CancellationToken ct)
    {
        if (cmd.UserId == current.UserId && !cmd.IsActive) throw new DomainException("You cannot disable your own account.");
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == cmd.UserId, ct) ?? throw new NotFoundException("User");
        user.SetActive(cmd.IsActive);
        if (!cmd.IsActive)
        {
            var sessions = await db.UserSessions.Where(s => s.UserId == user.Id && s.RevokedAt == null).ToListAsync(ct);
            sessions.ForEach(s => s.Revoke());
        }
        await db.SaveChangesAsync(ct);
    }
}

// ---- Own profile -----------------------------------------------------------

public record UpdateProfileCommand(string FullName, string? Designation, string? Email, string? PhoneNumber) : IRequest;

public class UpdateProfileValidator : AbstractValidator<UpdateProfileCommand>
{
    public UpdateProfileValidator()
    {
        RuleFor(x => x.FullName).NotEmpty().WithMessage("Full name is required.").MaximumLength(120);
        RuleFor(x => x.Email).EmailAddress().WithMessage("Email address is not valid.").When(x => !string.IsNullOrWhiteSpace(x.Email));
    }
}

public class UpdateProfileHandler(IAppDbContext db, ICurrentUser current) : IRequestHandler<UpdateProfileCommand>
{
    public async Task Handle(UpdateProfileCommand cmd, CancellationToken ct)
    {
        var email = User.NormalizeEmail(cmd.Email);
        var phone = User.NormalizePhone(cmd.PhoneNumber);
        if (email is not null && await db.Users.AnyAsync(u => u.Email == email && u.Id != current.UserId, ct))
            throw new ConflictException("Another account already uses this email.");
        if (phone is not null && await db.Users.AnyAsync(u => u.PhoneNumber == phone && u.Id != current.UserId, ct))
            throw new ConflictException("Another account already uses this mobile number.");

        var user = await db.Users.FirstAsync(u => u.Id == current.UserId, ct);
        user.UpdateProfile(cmd.FullName, cmd.Designation, email, phone);
        await db.SaveChangesAsync(ct);
    }
}

// ---- Own profile photo -----------------------------------------------------

/// <summary>Sets the signed-in user's photo. The browser crops it first; only JPEG, PNG and WebP are accepted.</summary>
public record UploadAvatarCommand(Stream Content) : IRequest;

public class UploadAvatarHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage) : IRequestHandler<UploadAvatarCommand>
{
    public const long MaxBytes = 5 * 1024 * 1024;

    public async Task Handle(UploadAvatarCommand cmd, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        await cmd.Content.CopyToAsync(buffer, ct);
        if (buffer.Length == 0) throw new DomainException("Choose a photo.");
        if (buffer.Length > MaxBytes) throw new DomainException("The photo is larger than 5 MB.");

        // Trust the file's own bytes, not the name or content type the browser sent.
        var ext = AvatarImage.Sniff(buffer.GetBuffer().AsSpan(0, (int)Math.Min(buffer.Length, 16)))
                  ?? throw new DomainException("The photo must be a JPEG, PNG or WebP image.");
        buffer.Position = 0;

        var user = await db.Users.FirstAsync(u => u.Id == current.UserId, ct);
        var file = await storage.SaveAsync(buffer, $"avatar{ext}", AvatarImage.ContentType(ext), $"avatars/{user.Id}", ct);
        var old = user.AvatarPath;
        // The version in the address makes browsers load the new photo instead of a cached one.
        user.SetAvatar(file.Path, $"api/avatars/{user.Id}?v={DateTime.UtcNow.Ticks}");
        await db.SaveChangesAsync(ct);
        if (old is not null) storage.Delete(old);
    }
}

public record RemoveAvatarCommand : IRequest;

public class RemoveAvatarHandler(IAppDbContext db, ICurrentUser current, IFileStorage storage) : IRequestHandler<RemoveAvatarCommand>
{
    public async Task Handle(RemoveAvatarCommand cmd, CancellationToken ct)
    {
        var user = await db.Users.FirstAsync(u => u.Id == current.UserId, ct);
        var old = user.AvatarPath;
        user.SetAvatar(null, null);
        await db.SaveChangesAsync(ct);
        if (old is not null) storage.Delete(old);
    }
}

/// <summary>Any signed-in user can see anyone's photo (it shows on boards, chat and reports).</summary>
public record GetAvatarQuery(Guid UserId) : IRequest<Features.Projects.FileDownload>;

public class GetAvatarHandler(IAppDbContext db, IFileStorage storage) : IRequestHandler<GetAvatarQuery, Features.Projects.FileDownload>
{
    public async Task<Features.Projects.FileDownload> Handle(GetAvatarQuery q, CancellationToken ct)
    {
        var path = await db.Users.AsNoTracking().Where(u => u.Id == q.UserId).Select(u => u.AvatarPath).FirstOrDefaultAsync(ct)
                   ?? throw new NotFoundException("Photo");
        var ext = Path.GetExtension(path).ToLowerInvariant();
        return new Features.Projects.FileDownload(storage.OpenRead(path), $"avatar{ext}", AvatarImage.ContentType(ext));
    }
}

public static class AvatarImage
{
    public static string? Sniff(ReadOnlySpan<byte> h)
    {
        if (h.Length >= 3 && h[0] == 0xFF && h[1] == 0xD8 && h[2] == 0xFF) return ".jpg";
        if (h.Length >= 8 && h[..8].SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return ".png";
        if (h.Length >= 12 && h[..4].SequenceEqual("RIFF"u8) && h[8..12].SequenceEqual("WEBP"u8)) return ".webp";
        return null;
    }

    public static string ContentType(string ext) => ext switch { ".png" => "image/png", ".webp" => "image/webp", _ => "image/jpeg" };
}
