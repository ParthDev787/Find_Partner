namespace FinalDating.Core.ApiClient;

/// <summary>Centralized API endpoint route templates shared across modules and tests.</summary>
public static class ApiEndpoints
{
    public static class Auth
    {
        public const string Base = "api/auth";
        public const string Login = "api/auth/login";
        public const string Register = "api/auth/register";
        public const string CheckUsername = "api/auth/check-username";
        public const string Refresh = "api/auth/refresh";
        public const string Logout = "api/auth/logout";
        public const string Me = "api/auth/me";
    }

    public static class Profiles
    {
        public const string Base = "api/profiles";
        public const string Me = "api/profiles/me";
        public const string Photos = "api/profiles/me/photos";
        public const string Interests = "api/profiles/catalog/interests";
    }

    public static class Discovery
    {
        public const string Base = "api/discovery";
        public const string Feed = "api/discovery/feed";
        public const string Preferences = "api/discovery/preferences";
    }

    public static class Matches
    {
        public const string Base = "api/matches";
        public const string Swipe = "api/matches/swipe";
        public const string Likes = "api/matches/likes";
        public const string Requests = "api/matches/requests";
        public const string Notifications = "api/matches/notifications";
    }

    public static class Chat
    {
        public const string Base = "api/chat";
        public const string Conversations = "api/chat/conversations";
        public const string Keys = "api/chat/keys";
        public const string ChatHub = "/hubs/chat";
        public const string PresenceHub = "/hubs/presence";
    }

    public static class Subscriptions
    {
        public const string Base = "api/subscriptions";
        public const string Plans = "api/subscriptions/plans";
        public const string Current = "api/subscriptions/current";
        public const string Subscribe = "api/subscriptions/subscribe";
    }

    public static class Safety
    {
        public const string Base = "api/safety";
        public const string Reports = "api/safety/reports";
        public const string Blocks = "api/safety/blocks";
        public const string Members = "api/safety/members";
        public const string AdminQueue = "api/safety/admin/reports";
    }

    public static class Feedback
    {
        public const string Base = "api/feedback";
        public const string AdminList = "api/feedback/admin";
    }

    public static class AdminAccess
    {
        public const string Base = "api/admin/access";
        public const string PhotosPending = "api/admin/access/photos/pending";
    }

    public static class Logs
    {
        public const string Base = "api/logs";
    }
}
