using FinalDating.Core.ApiClient;
using FinalDating.Core.Auth;
using FinalDating.Core.DTOs;
using FinalDating.Module.Chat.Services;
using FinalDating.Shared.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;

namespace FinalDating.Module.Chat.Controllers;

[Authorize]
[Route(ApiEndpoints.Chat.Base)]
public sealed class ChatController(ChatService service) : EnvelopeControllerBase
{
    [HttpGet("conversations")]
    [RequireApiPermission("chat.view")]
    public async Task<ActionResult<ApiResponseEnvelope<IReadOnlyList<ConversationSummaryDto>>>> GetConversations() =>
        Envelope(await service.GetConversationsAsync());

    [HttpGet("conversations/{token}/messages")]
    [RequireApiPermission("chat.view")]
    public async Task<ActionResult<ApiResponseEnvelope<PagedResult<ChatMessageDto>>>> GetMessages(
        string token, [FromQuery] int page = 1, [FromQuery] int pageSize = 50) =>
        Envelope(await service.GetMessagesAsync(token, page, pageSize));

    [HttpPost("conversations/{token}/messages")]
    [EnableRateLimiting("ChatSendLimiter")]
    [RequireApiPermission("chat.send")]
    public async Task<ActionResult<ApiResponseEnvelope<ChatMessageDto>>> SendMessage(
        string token, [FromBody] SendMessageRequest request) =>
        Envelope(await service.SendMessageAsync(token, request));

    [HttpPost("conversations/{token}/read")]
    [RequireApiPermission("chat.view")]
    public async Task<ActionResult<ApiResponseEnvelope<bool>>> MarkRead(string token) =>
        Envelope(await service.MarkReadAsync(token));

    [HttpPost("keys")]
    [RequireApiPermission("chat.view")]
    public async Task<ActionResult<ApiResponseEnvelope<UserPublicKeyDto>>> PublishKey([FromBody] PublicKeyUploadRequest request) =>
        Envelope(await service.PublishPublicKeyAsync(request));

    [HttpGet("keys/{userToken}")]
    [RequireApiPermission("chat.view")]
    public async Task<ActionResult<ApiResponseEnvelope<UserPublicKeyDto>>> GetPublicKey(string userToken) =>
        Envelope(await service.GetPublicKeyByUserTokenAsync(userToken));
}
