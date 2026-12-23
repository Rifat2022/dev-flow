using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using DevManagement.Application.Common;
using DevManagement.Domain.Authorization;
using DevManagement.Domain.Entities;
using DevManagement.Domain.Exceptions;
using DevManagement.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Options;
using Microsoft.IdentityModel.Tokens;

namespace DevManagement.Infrastructure.Services;

public class JwtOptions
{
    public string Issuer { get; set; } = "DevManagement";
    public string Audience { get; set; } = "DevManagement";
    /// <summary>At least 32 characters. Keep the real key out of source control.</summary>
    public string Key { get; set; } = default!;
    public int AccessTokenMinutes { get; set; } = 15;
    public int RefreshTokenDays { get; set; } = 14;
}

public class StorageOptions
{
    public string RootPath { get; set; } = "storage";
    public long MaxFileSizeMb { get; set; } = 200;
}

public class PasswordHasher : IPasswordHasher
{
    public string Hash(string password) => BCrypt.Net.BCrypt.HashPassword(password, workFactor: 11);
    public bool Verify(string password, string hash) => BCrypt.Net.BCrypt.Verify(password, hash);
}

public class TokenService(IOptions<JwtOptions> options) : ITokenService
{
    private readonly JwtOptions _o = options.Value;

    public TimeSpan RefreshTokenLifetime => TimeSpan.FromDays(_o.RefreshTokenDays);

    public AccessToken CreateAccessToken(User user, Guid sessionId)
    {
        var expires = DateTime.UtcNow.AddMinutes(_o.AccessTokenMinutes);
        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Name, user.FullName),
            new(JwtRegisteredClaimNames.Sid, sessionId.ToString()),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };
        var creds = new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_o.Key)), SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(_o.Issuer, _o.Audience, claims, expires: expires, signingCredentials: creds);
        return new AccessToken(new JwtSecurityTokenHandler().WriteToken(token), expires);
    }

    public string CreateRefreshToken() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    public string HashToken(string token) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}

/// <summary>Stores files on the local disk under Storage:RootPath. Swap for S3/Azure Blob later behind the same interface.</summary>
public class LocalFileStorage(IOptions<StorageOptions> options) : IFileStorage
{
    private readonly string _root = Path.GetFullPath(options.Value.RootPath);
    private readonly long _maxBytes = options.Value.MaxFileSizeMb * 1024 * 1024;

    private static readonly HashSet<string> Blocked = [".exe", ".bat", ".cmd", ".msi", ".ps1", ".sh", ".dll", ".com", ".scr", ".vbs"];

    public async Task<StoredFile> SaveAsync(Stream content, string fileName, string contentType, string folder, CancellationToken ct)
    {
        var safeName = Path.GetFileName(fileName).Trim();
        if (string.IsNullOrWhiteSpace(safeName)) safeName = "file";
        var ext = Path.GetExtension(safeName).ToLowerInvariant();
        if (Blocked.Contains(ext)) throw new DomainException($"Files of type {ext} are not allowed.");

        var relative = Path.Combine(folder, DateTime.UtcNow.ToString("yyyyMM"), $"{Guid.NewGuid():N}{ext}").Replace('\\', '/');
        var full = Resolve(relative);
        Directory.CreateDirectory(Path.GetDirectoryName(full)!);

        long size;
        await using (var target = File.Create(full))
        {
            await content.CopyToAsync(target, ct);
            size = target.Length;
        }
        if (size > _maxBytes)
        {
            File.Delete(full);
            throw new DomainException($"The file is larger than {_maxBytes / 1024 / 1024} MB.");
        }
        return new StoredFile(relative, safeName, string.IsNullOrWhiteSpace(contentType) ? "application/octet-stream" : contentType, size);
    }

    public Stream OpenRead(string path)
    {
        var full = Resolve(path);
        if (!File.Exists(full)) throw new NotFoundException("File");
        return File.OpenRead(full);
    }

    public void Delete(string path)
    {
        var full = Resolve(path);
        if (File.Exists(full)) File.Delete(full);
    }

    private string Resolve(string relative)
    {
        var full = Path.GetFullPath(Path.Combine(_root, relative));
        if (!full.StartsWith(_root, StringComparison.OrdinalIgnoreCase)) throw new ForbiddenException("Invalid file path.");
        return full;
    }
}

/// <summary>
/// Effective permissions = permissions of the user's roles + the user's extra permissions.
/// Cached for 10 minutes; cleared right away when roles or user access change.
/// </summary>
public class PermissionService(AppDbContext db, IMemoryCache cache) : IPermissionService
{
    private static int _generation; // bumping it clears every user's cache entry at once

    private static string Key(Guid userId) => $"perms:{_generation}:{userId}";

    public async Task<IReadOnlySet<string>> GetPermissionsAsync(Guid userId, CancellationToken ct = default)
    {
        if (cache.TryGetValue(Key(userId), out IReadOnlySet<string>? cached) && cached is not null) return cached;

        var user = await db.Users.AsNoTracking()
            .Where(u => u.Id == userId && u.IsActive)
            .Select(u => new
            {
                IsSuperAdmin = u.Roles.Any(r => r.Role!.Name == SystemRoles.SuperAdmin),
                FromRoles = u.Roles.SelectMany(r => r.Role!.Permissions.Select(p => p.PermissionKey)).ToList(),
                Extra = u.ExtraPermissions.Select(p => p.PermissionKey).ToList()
            })
            .FirstOrDefaultAsync(ct);

        IReadOnlySet<string> result = user is null
            ? new HashSet<string>()
            : user.IsSuperAdmin
                ? Permissions.All.Select(p => p.Key).ToHashSet()
                : user.FromRoles.Concat(user.Extra).ToHashSet();

        cache.Set(Key(userId), result, TimeSpan.FromMinutes(10));
        return result;
    }

    public void Invalidate(Guid userId) => cache.Remove(Key(userId));
    public void InvalidateAll() => Interlocked.Increment(ref _generation);
}
