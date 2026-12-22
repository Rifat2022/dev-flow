using DevManagement.Domain.Authorization;
using DevManagement.Domain.Entities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace DevManagement.Infrastructure.Persistence;

/// <summary>Applies migrations and makes sure the two system roles exist. Safe to run on every start.</summary>
public static class DbSeeder
{
    public static async Task SeedAsync(AppDbContext db, ILogger logger)
    {
        await db.Database.MigrateAsync();

        var superAdmin = await db.Roles.Include(r => r.Permissions).FirstOrDefaultAsync(r => r.Name == SystemRoles.SuperAdmin);
        var allKeys = Permissions.All.Select(p => p.Key).ToList();
        if (superAdmin is null)
            db.Roles.Add(Role.Create(SystemRoles.SuperAdmin, "Full access to everything", allKeys, isSystem: true));
        else
            superAdmin.SetPermissions(allKeys); // picks up permissions added in new releases

        if (!await db.Roles.AnyAsync(r => r.Name == SystemRoles.User))
            db.Roles.Add(Role.Create(SystemRoles.User, "Default role for every new account", Permissions.DefaultUser, isSystem: true));

        await db.SaveChangesAsync();
        logger.LogInformation("Database is up to date and system roles are seeded.");
    }
}
