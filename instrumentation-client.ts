// Vercel BotID (Basic checks, free): attaches an invisible browser check to POSTs on the public partner form.
// The server side (checkBotId in app/support/actions.ts) rejects automated clients. Real visitors see nothing.
import { initBotId } from "botid/client/core";

initBotId({
  protect: [{ path: "/support", method: "POST" }],
});
