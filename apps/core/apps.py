from django.apps import AppConfig

class CoreConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.core'

    def ready(self):
        # Register global pre_delete signal handler (does not touch the database)
        from apps.core.audit import register_audit_signals
        register_audit_signals()
