import contextvars
import time
from django.http import HttpResponse, JsonResponse
from django.conf import settings
from django.core.cache import cache

# Global thread/async-safe context variables to hold the current user & request
_current_user = contextvars.ContextVar('current_user', default=None)
_current_request = contextvars.ContextVar('current_request', default=None)
class CorsMiddleware:
    """
    Middleware to inject CORS headers for browser requests from authorized frontend
    origins and handle preflight OPTIONS requests.
    Reads allowed origins from settings.CORS_ALLOWED_ORIGINS.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        raw_origin = request.META.get('HTTP_ORIGIN', '')
        origin = raw_origin.rstrip('/')
        allowed_origins = [o.rstrip('/') for o in getattr(settings, 'CORS_ALLOWED_ORIGINS', [])]

        # In DEBUG mode, also allow any localhost origin for convenience
        is_allowed = origin in allowed_origins
        if not is_allowed and (settings.DEBUG or 'localhost' in origin or '127.0.0.1' in origin or 'admin.poshplexbd.com' in origin):
            is_allowed = True

        if request.method == "OPTIONS":
            response = HttpResponse(status=204)
        else:
            response = self.get_response(request)

        if is_allowed and raw_origin:
            response["Access-Control-Allow-Origin"] = raw_origin
            response["Access-Control-Allow-Credentials"] = "true"
        elif not raw_origin:
            # Non-browser requests (curl, server-to-server) — allow without CORS header
            pass

        response["Access-Control-Allow-Methods"] = "GET, POST, PUT, PATCH, DELETE, OPTIONS"
        
        req_headers = request.META.get('HTTP_ACCESS_CONTROL_REQUEST_HEADERS')
        if req_headers:
            response["Access-Control-Allow-Headers"] = req_headers
        else:
            response["Access-Control-Allow-Headers"] = "Content-Type, Authorization, X-Requested-With, Accept, Origin, Cache-Control, Pragma, X-CSRFToken"
            
        response["Access-Control-Max-Age"] = "86400"
        
        # Ensure API responses are never cached by edge networks (like Cloudflare) or browsers
        if request.path.startswith('/api/'):
            response["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
            
        return response


class RateLimitMiddleware:
    """
    Simple in-memory rate limiting middleware.
    Limits requests per IP to RATE_LIMIT_PER_MINUTE (default: 1000).
    For production with multiple workers, use Redis-based rate limiting.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        rate_limit = getattr(settings, 'RATE_LIMIT_PER_MINUTE', 1000)
        
        # Skip rate limiting for health checks, static files, and in DEBUG mode
        if settings.DEBUG or request.path.startswith('/static/') or request.path.startswith('/media/') or request.path == '/api/v1/health':
            return self.get_response(request)

        # Skip rate limiting for Admin panel operations to prevent blocking staff during bulk actions or order processing
        origin = request.META.get('HTTP_ORIGIN', '')
        referer = request.META.get('HTTP_REFERER', '')
        if 'admin.poshplexbd.com' in origin or 'admin.poshplexbd.com' in referer:
            return self.get_response(request)

        ip = self._get_client_ip(request)
        
        # Skip rate limiting for internal server-to-server communication (Next.js fetching Django)
        if ip.startswith('172.') or ip.startswith('192.168.') or ip.startswith('10.') or ip == '127.0.0.1':
            return self.get_response(request)
        cache_key = f"rl_{ip}"
        now = time.time()
        window_start = now - 60  # 1-minute sliding window

        # Retrieve request timestamps from cache
        requests = cache.get(cache_key, [])
        # Clean old entries and count recent requests
        requests = [t for t in requests if t > window_start]

        if len(requests) >= rate_limit:
            return JsonResponse(
                {"detail": "Rate limit exceeded. Please try again in a minute."},
                status=429
            )

        requests.append(now)
        cache.set(cache_key, requests, timeout=60)
        return self.get_response(request)

    def _get_client_ip(self, request):
        """Extract client IP, respecting X-Forwarded-For behind proxies."""
        xff = request.META.get('HTTP_X_FORWARDED_FOR')
        if xff:
            return xff.split(',')[0].strip()
        return request.META.get('REMOTE_ADDR', '0.0.0.0')


def get_current_user():
    """Retrieve the current user from context."""
    return _current_user.get()

def set_current_user(user):
    """Explicitly set the current user in context (useful for JWT auth, tests, or scripts)."""
    return _current_user.set(user)

def get_current_request():
    """Retrieve the current HTTP request from context."""
    return _current_request.get()

class AuditMiddleware:
    """
    Middleware to capture the current HTTP request and authenticated user
    and set them in context variables for audit and deletion logging.
    Django Ninja JWT authentication also updates ``_current_user`` inside
    ``BearerAuth.authenticate`` so API deletions record the exact staff actor.
    """
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, 'user', None)
        if user and user.is_authenticated:
            user_token = _current_user.set(user)
        else:
            user_token = _current_user.set(None)
        req_token = _current_request.set(request)
            
        try:
            response = self.get_response(request)
        finally:
            # Safely reset context to prevent leaks between requests
            _current_user.reset(user_token)
            _current_request.reset(req_token)
            
        return response
