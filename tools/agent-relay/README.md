# Agent relay

A small Claude Code plugin. While an agent works, it posts its status to
`/.netlify/functions/agent-relay`, and JUBLIS (the owner's private dashboard)
reads the board and moves the figures.

**Sent:** session id, helper id, repository name, cloud or local, state
(working, waiting, resting, ended), kind of work, file name or tool name.
**Never sent:** prompts, commands, file contents, folder paths, question text,
replies. The server refuses a note with any other field.

## Set up
1. Run `supabase/agent_relay_2026_12.sql` in the Supabase SQL editor.
2. In Netlify, add `AGENT_RELAY_POST_TOKEN` and `AGENT_RELAY_READ_TOKEN`: two
   different random strings of 32 characters or more. Redeploy.
3. Cloud sessions: in each cloud environment, add the **post** token as a network
   secret for `vantagevision.netlify.app`, header `X-Agent-Relay-Token`, no prefix.
   Then upload the zip of this folder at claude.ai/customize/plugins.
4. Sessions on the PC: set the environment variable `AGENT_RELAY_TOKEN` to the
   **post** token and install this plugin there too.
5. JUBLIS gets the **read** token, and nothing else.

`npm run check:agentrelay` tests both ends. To build the zip:
`git archive --format=zip -o agent-relay.zip HEAD:tools/agent-relay`

## Known gaps
- A permission prompt shows as waiting after about six seconds, not at once: the
  immediate signal also fires for checks that are approved without you.
- A session holding several repositories shows its folder's name until it opens a
  file in one of them.
- After you approve a permission, the agent shows as waiting until that tool ends.
- The board can't stop or instruct an agent. It only shows status.
