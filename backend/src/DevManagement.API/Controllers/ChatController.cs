using DevManagement.API.Infrastructure;
using DevManagement.Application.Features.Chat;
using DevManagement.Domain.Authorization;
using MediatR;
using Microsoft.AspNetCore.Mvc;

namespace DevManagement.API.Controllers;

[ApiController]
[Route("api/chat")]
[HasPermission(Permissions.ChatUse)]
public class ChatController(ISender mediator) : ControllerBase
{
    [HttpGet("conversations")]
    public Task<IReadOnlyList<ConversationDto>> Conversations(CancellationToken ct) => mediator.Send(new GetConversationsQuery(), ct);

    [HttpGet("conversations/{id:guid}")]
    public Task<ConversationDetailDto> Conversation(Guid id, CancellationToken ct) => mediator.Send(new GetConversationQuery(id), ct);

    [HttpPost("direct/{userId:guid}")]
    public Task<Guid> StartDirect(Guid userId, CancellationToken ct) => mediator.Send(new StartDirectChatCommand(userId), ct);

    [HttpPost("groups")]
    public Task<Guid> CreateGroup(CreateGroupCommand cmd, CancellationToken ct) => mediator.Send(cmd, ct);

    [HttpPut("groups/{id:guid}")]
    public async Task<IActionResult> UpdateGroup(Guid id, UpdateGroupMembersCommand cmd, CancellationToken ct)
    {
        await mediator.Send(cmd with { ConversationId = id }, ct);
        return NoContent();
    }

    [HttpGet("conversations/{id:guid}/messages")]
    public Task<IReadOnlyList<MessageDto>> Messages(Guid id, [FromQuery] DateTime? before, CancellationToken ct) =>
        mediator.Send(new GetMessagesQuery(id, before), ct);

    [HttpPost("conversations/{id:guid}/messages"), RequestSizeLimit(UploadLimits.Request)]
    public async Task<MessageDto> Send(Guid id, [FromForm] string? content, IFormFile? file, CancellationToken ct)
    {
        await using var stream = file?.OpenReadStream();
        return await mediator.Send(new SendMessageCommand(id, content, stream, file?.FileName, file?.ContentType), ct);
    }

    [HttpPost("conversations/{id:guid}/read")]
    public async Task<IActionResult> MarkRead(Guid id, CancellationToken ct)
    {
        await mediator.Send(new MarkConversationReadCommand(id), ct);
        return NoContent();
    }

    [HttpDelete("messages/{messageId:guid}")]
    public async Task<IActionResult> DeleteMessage(Guid messageId, CancellationToken ct)
    {
        await mediator.Send(new DeleteMessageCommand(messageId), ct);
        return NoContent();
    }

    [HttpGet("messages/{messageId:guid}/file")]
    public async Task<IActionResult> Download(Guid messageId, CancellationToken ct)
    {
        var file = await mediator.Send(new DownloadMessageFileQuery(messageId), ct);
        return File(file.Content, file.ContentType, file.FileName, enableRangeProcessing: true);
    }
}
