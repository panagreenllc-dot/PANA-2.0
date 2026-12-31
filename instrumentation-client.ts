// Vercel BotID (Basic checks, free): attaches an invisible browser check to POSTs on the public partner form and the Tech Con registration form.
// The server side (checkBotId in app/support/actions.ts) rejects automated clients. Real visitors see nothing.
import { initBotId } from "botid/client/core";

initBotId({
  protect: [
    { path: "/support", method: "POST" },
    // Public Tech Con registration form (server action POST).
    { path: "/techcon/register", method: "POST" },
  ],
});
