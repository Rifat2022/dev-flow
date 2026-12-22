using DevManagement.API.Infrastructure;
using DevManagement.Application.Common;
using DevManagement.Application.Features.Admin;
using DevManagement.Domain.Authorization;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DevManagement.API.Controllers;

[ApiController]
[Route("api/roles")]
[Authorize]
public class RolesController(ISender mediator) : ControllerBase
{
    [HttpGet("permissions")]
    public Task<IReadOnlyList<PermissionInfo>> Catalog(CancellationToken ct) => mediator.Send(new GetPermissionCatalogQuery(), ct);

    [HttpGet, HasPermission(Permissions.RolesManage)]
    public Task<IReadOnlyList<RoleDto>> List(CancellationToken ct) => mediator.Send(new GetRolesQuery(), ct);

    [HttpPost, HasPermission(Permissions.RolesManage)]
    public Task<Guid> Create(SaveRoleCommand cmd, CancellationToken ct) => mediator.Send(cmd with { Id = null }, ct);

    [HttpPut("{id:guid}"), HasPermission(Permissions.RolesManage)]
    public Task<Guid> Update(Guid id, SaveRoleCommand cmd, CancellationToken ct) => mediator.Send(cmd with { Id = id }, ct);

    [HttpDelete("{id:guid}"), HasPermission(Permissions.RolesManage)]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await mediator.Send(new DeleteRoleCommand(id), ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/users")]
[Authorize]
public class UsersController(ISender mediator) : ControllerBase
{
    /// <summary>Picker search for any signed-in user (add member, start chat).</summary>
    [HttpGet("search")]
    public Task<IReadOnlyList<UserBrief>> Search([FromQuery] string? term, CancellationToken ct) =>
        mediator.Send(new SearchUsersQuery(term), ct);

    [HttpGet, HasPermission(Permissions.UsersView)]
    public Task<PagedResult<UserListItemDto>> List([FromQuery] string? search, [FromQuery] int page = 1,
        [FromQuery] int pageSize = 20, CancellationToken ct = default) =>
        mediator.Send(new GetUsersQuery(search, page, pageSize), ct);

    [HttpGet("{id:guid}/access"), HasPermission(Permissions.UsersView)]
    public Task<UserAccessDto> Access(Guid id, CancellationToken ct) => mediator.Send(new GetUserAccessQuery(id), ct);

    public record SetAccessBody(List<Guid> RoleIds, List<string> ExtraPermissions);

    [HttpPut("{id:guid}/access"), HasPermission(Permissions.UsersManage)]
    public async Task<UserAccessDto> SetAccess(Guid id, SetAccessBody body, CancellationToken ct)
    {
        await mediator.Send(new SetUserAccessCommand(id, body.RoleIds, body.ExtraPermissions), ct);
        return await mediator.Send(new GetUserAccessQuery(id), ct);
    }

    public record SetActiveBody(bool IsActive);

    [HttpPut("{id:guid}/active"), HasPermission(Permissions.UsersManage)]
    public async Task<IActionResult> SetActive(Guid id, SetActiveBody body, CancellationToken ct)
    {
        await mediator.Send(new SetUserActiveCommand(id, body.IsActive), ct);
        return NoContent();
    }
}
