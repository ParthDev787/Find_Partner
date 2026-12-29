namespace FinalDating.Core.ApiClient;

/// <summary>Standard result wrapper returned by all module services.</summary>
public sealed class ApiResult<T>
{
    public bool Success { get; init; }
    public T? Data { get; init; }
    public string? ErrorCode { get; init; }
    public string? Message { get; init; }

    public static ApiResult<T> Ok(T data, string? message = null) => new()
    {
        Success = true,
        Data = data,
        Message = message
    };

    public static ApiResult<T> Fail(string errorCode, string message) => new()
    {
        Success = false,
        ErrorCode = errorCode,
        Message = message
    };
}

/// <summary>Consistent HTTP envelope serialized by all portal controllers.</summary>
public sealed record ApiResponseEnvelope<T>(
    bool IsSuccess,
    T? Data,
    string? ErrorCode,
    string? Message)
{
    public static ApiResponseEnvelope<T> FromResult(ApiResult<T> result) =>
        new(result.Success, result.Data, result.ErrorCode, result.Message);
}

public sealed class PagedResult<T>
{
    public IReadOnlyList<T> Items { get; init; } = [];
    public int TotalCount { get; init; }
    public int Page { get; init; }
    public int PageSize { get; init; }
    public int TotalPages => PageSize <= 0 ? 0 : (int)Math.Ceiling(TotalCount / (double)PageSize);
}
