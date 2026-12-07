"""Config flow: one click, nothing to configure."""
from homeassistant.config_entries import ConfigFlow

from . import DOMAIN


class AetherOpalineConfigFlow(ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        if user_input is not None:
            return self.async_create_entry(title="Aether Opaline", data={})
        return self.async_show_form(step_id="user")
