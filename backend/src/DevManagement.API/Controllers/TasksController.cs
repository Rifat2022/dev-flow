using DevManagement.API.Infrastructure;
using DevManagement.Application.Features.Tasks;
using DevManagement.Domain.Authorization;
using MediatR;
using Microsoft.AspNetCore.Mvc;

namespace DevManagement.API.Controllers;

[ApiController]
[Route("api/tasks")]
[HasPermission(Permissions.TasksView)]
public class TasksController(ISender mediator) : ControllerBase
{
    [HttpGet("board/{projectId:guid}")]
    public Task<BoardDto> Board(Guid projectId, [FromQuery] Guid? sprintId, [FromQuery] Guid? assigneeId,
        [FromQuery] string? search, CancellationToken ct) =>
        mediator.Send(new GetBoardQuery(projectId, sprintId, assigneeId, search), ct);

    [HttpGet("mine")]
    public Task<IReadOnlyList<MyTaskDto>> Mine([FromQuery] bool includeFinished, CancellationToken ct) =>
        mediator.Send(new GetMyTasksQuery(includeFinished), ct);

    [HttpGet("{id:guid}")]
    public Task<TaskDetailDto> Get(Guid id, CancellationToken ct) => mediator.Send(new GetTaskQuery(id), ct);

    [HttpPost]
    public Task<Guid> Create(CreateTaskCommand cmd, CancellationToken ct) => mediator.Send(cmd, ct);

    [HttpPut("{id:guid}")]
    public async Task<IActionResult> Update(Guid id, UpdateTaskCommand cmd, CancellationToken ct)
    {
        await mediator.Send(cmd with { Id = id }, ct);
        return NoContent();
    }

    [HttpDelete("{id:guid}")]
    public async Task<IActionResult> Delete(Guid id, CancellationToken ct)
    {
        await mediator.Send(new DeleteTaskCommand(id), ct);
        return NoContent();
    }

    [HttpPut("{id:guid}/move")]
    public Task<TaskCardDto> Move(Guid id, MoveTaskCommand cmd, CancellationToken ct) => mediator.Send(cmd with { Id = id }, ct);

    [HttpPut("{id:guid}/assign")]
    public async Task<IActionResult> Assign(Guid id, AssignTaskCommand cmd, CancellationToken ct)
    {
        await mediator.Send(cmd with { Id = id }, ct);
        return NoContent();
    }

    [HttpPost("{id:guid}/comments")]
    public Task<Guid> Comment(Guid id, AddTaskCommentCommand cmd, CancellationToken ct) => mediator.Send(cmd with { TaskId = id }, ct);

    [HttpPost("{id:guid}/attachments"), RequestSizeLimit(UploadLimits.Request)]
    public async Task<Guid> Attach(Guid id, IFormFile file, CancellationToken ct)
    {
        await using var stream = file.OpenReadStream();
        return await mediator.Send(new AddTaskAttachmentCommand(id, stream, file.FileName, file.ContentType), ct);
    }

    [HttpGet("attachments/{attachmentId:guid}")]
    public async Task<IActionResult> Download(Guid attachmentId, CancellationToken ct)
    {
        var file = await mediator.Send(new DownloadTaskAttachmentQuery(attachmentId), ct);
        return File(file.Content, file.ContentType, file.FileName, enableRangeProcessing: true);
    }

    [HttpDelete("attachments/{attachmentId:guid}")]
    public async Task<IActionResult> DeleteAttachment(Guid attachmentId, CancellationToken ct)
    {
        await mediator.Send(new DeleteTaskAttachmentCommand(attachmentId), ct);
        return NoContent();
    }
}
