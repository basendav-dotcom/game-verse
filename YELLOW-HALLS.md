# Yellow Halls online co-op

Yellow Halls supports two-player cooperative rooms using Supabase Realtime
broadcast and presence. Rooms are temporary, identified by an invite code, and
do not require a database or player accounts. The room creator hosts the game
simulation; the other player sends controls and receives game-state updates.
Solo play remains available without Supabase configuration.

## Configure Supabase

1. Create a Supabase project.
2. In **Project Settings → API**, copy the project URL and the `anon`/publishable
   key. Never use a `service_role` or secret key in the browser.
3. Add these environment variables to the local environment or site deployment:

   ```sh
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```

   For local development, copy `.env.example` to `.env.local` and fill in the
   project values. Rebuild/redeploy the site after changing deployment variables.
4. Ensure Realtime is enabled for the project.

Choose **Create room** in Yellow Halls and share the displayed room code or link.
The other player enters the code or opens the link, then the host starts the run.
Both players share keys, supplies, the monster, and the escape objective. A room
ends when either player escapes or is caught.

Rooms are public Realtime channels protected only by their randomly generated
invite code; do not use them to transmit private information. The host browser
must remain connected for the duration of a run.
