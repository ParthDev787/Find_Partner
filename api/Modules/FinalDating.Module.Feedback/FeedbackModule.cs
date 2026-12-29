using System.Reflection;
using FinalDating.Core.Modules;
using FinalDating.Module.Feedback.Services;
using Microsoft.Extensions.DependencyInjection;

namespace FinalDating.Module.Feedback;

public sealed class FeedbackModule : IApiModule
{
    public string ModuleCode => "feedback";
    public string DisplayName => "Feedback & Issue Reports";
    public string Icon => "chat-left-text";
    public IReadOnlyList<PortalType> SupportedPortals => [PortalType.Website, PortalType.App, PortalType.Admin];

    public IReadOnlyList<ModulePermissionDescriptor> DeclaredPermissions =>
    [
        new("feedback.view", "View Feedback", "View submitted bug reports and feedback.", [PortalType.Website, PortalType.App]),
        new("feedback.submit", "Submit Feedback", "Submit bug reports with screenshots and video attachments.", [PortalType.Website, PortalType.App]),
        new("feedback.moderate", "Review Feedback Inbox", "Review and triage all user feedback in Admin portal.", [PortalType.Admin])
    ];

    public IReadOnlyList<ModuleMenuDescriptor> MenuItems =>
    [
        new("Feedback", "/feedback", "chat-square-text", 7, "feedback.view"),
        new("Feedback Inbox", "/admin/feedback", "inbox", 23, "feedback.moderate", AdminOnly: true)
    ];

    public Assembly ControllerAssembly => typeof(FeedbackModule).Assembly;

    public void ConfigureServices(IServiceCollection services)
    {
        services.AddScoped<FeedbackService>();
    }
}
