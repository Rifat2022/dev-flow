using DevManagement.API.Infrastructure;
using DevManagement.Application.Features.Projects;
using DevManagement.Domain.Authorization;
using DevManagement.Domain.Enums;
using MediatR;
using Microsoft.AspNetCore.Mvc;

namespace DevManagement.API.Controllers;

[ApiController]
[Route("api/projects")]
[HasPermission(Permissions.ProjectsView)]
public class ProjectsController(ISender mediator) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<ProjectListItemDto>> List([FromQuery] bool includeArchived, CancellationToken ct) =>
        mediator.Send(new GetMyProjectsQuery(includeArchived), ct);

    [HttpGet("{id:guid}")]
    public Task<ProjectDetailDto> Get(Guid id, CancellationToken ct) => mediator.Send(new GetProjectQuery(id), ct);

    [HttpPost, HasPermission(Permissions.ProjectsCreate)]
    public Task<Guid> Create(CreateProjectCommand cmd, CancellationToken ct) => mediator.Send(cmd, ct);

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, UpdateProjectCommand cmd, CancellationToken ct)
    {
        await mediator.Send(cmd with { Id = id }, ct);
        return NoContent();
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await mediator.Send(new DeleteProjectCommand(id), ct);
        return NoContent();
    }

    // ---- Members ----

    [HttpPost("{id:guid}/members")]
    public async Task<IActionResult> AddMembers(Guid id, List<AddMemberItem> members, CancellationToken ct)
    {
        await mediator.Send(new AddProjectMembersCommand(id, members), ct);
        return NoContent();
    }

    public record RoleBody(ProjectRole Role);

    [HttpPut("{id:guid}/members/{userId:guid}")]
    public async Task<IActionResult> ChangeRole(Guid id, Guid userId, RoleBody body, CancellationToken ct)
    {
        await mediator.Send(new ChangeMemberRoleCommand(id, userId, body.Role), ct);
        return NoContent();
    }

    [HttpDelete("{id:guid}/members/{userId:guid}")]
    public async Task<IActionResult> RemoveMember(Guid id, Guid userId, CancellationToken ct)
    {
        await mediator.Send(new RemoveMemberCommand(id, userId), ct);
        return NoContent();
    }

    // ---- Sprints ----

    [HttpGet("{id:guid}/sprints")]
    public Task<IReadOnlyList<SprintDto>> Sprints(Guid id, CancellationToken ct) => mediator.Send(new GetSprintsQuery(id), ct);

    [HttpPost("{id:guid}/sprints")]
    public Task<Guid> CreateSprint(Guid id, SaveSprintCommand cmd, CancellationToken ct) =>
        mediator.Send(cmd with { ProjectId = id, Id = null }, ct);

    [HttpPut("{id:guid}/sprints/{sprintId:guid}")]
    public Task<Guid> UpdateSprint(Guid id, Guid sprintId, SaveSprintCommand cmd, CancellationToken ct) =>
        mediator.Send(cmd with { ProjectId = id, Id = sprintId }, ct);

    [HttpDelete("{id:guid}/sprints/{sprintId:guid}")]
    public async Task<IActionResult> DeleteSprint(Guid id, Guid sprintId, CancellationToken ct)
    {
        await mediator.Send(new DeleteSprintCommand(id, sprintId), ct);
        return NoContent();
    }
}

[ApiController]
[Route("api/resources")]
[HasPermission(Permissions.ResourcesView)]
public class ResourcesController(ISender mediator) : ControllerBase
{
    [HttpGet]
    public Task<IReadOnlyList<ResourceDto>> List([FromQuery] Guid? projectId, [FromQuery] string? search, CancellationToken ct) =>
        mediator.Send(new GetResourcesQuery(projectId, search), ct);

    [HttpPost, HasPermission(Permissions.ResourcesUpload), RequestSizeLimit(UploadLimits.Request)]
    public async Task<Guid> Upload([FromForm] Guid projectId, [FromForm] string? title, [FromForm] string? description,
        [FromForm] string? folder, IFormFile file, CancellationToken ct)
    {
        await using var stream = file.OpenReadStream();
        return await mediator.Send(new UploadResourceCommand(projectId, title, description, folder, stream, file.FileName, file.ContentType), ct);
    }

    [HttpGet("{id:guid}/download")]
    public async Task<IActionResult> Download(Guid id, CancellationToken ct)
    {
        var file = await mediator.Send(new DownloadResourceQuery(id), ct);
        return File(file.Content, file.ContentType, file.FileName);
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await mediator.Send(new DeleteResourceCommand(id), ct);
        return NoContent();
    }
}
