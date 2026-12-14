# Connect an assistant to Markup

Markup serves MCP over Streamable HTTP directly from the Convex deployment used by the Vercel build. There is no additional server process.

1. In [WorkOS Connect](https://workos.com/docs/authkit/mcp), enable MCP for the same AuthKit environment as Markup. Register the exact resource indicator `https://YOUR-DEPLOYMENT.convex.site/mcp` and allow the intended clients.
2. Set `MCP_AUTHKIT_ISSUER` in that Convex deployment to the AuthKit domain including https, without a path. Convex provides `CONVEX_SITE_URL`. The endpoint returns 503 when unconfigured.
3. Deploy the Convex functions with the matching frontend using the existing Vercel build. The UI derives the endpoint from `NEXT_PUBLIC_CONVEX_URL`. For custom hosts set `NEXT_PUBLIC_CONVEX_SITE_URL` to the same public Convex site origin.
4. Sign in, open the intended workspace, then choose Settings → Account → Profile → Connect an AI assistant via MCP. Enable the minimum permissions and copy the URL to your assistant. Sign in through WorkOS and reconnect after permission changes to refresh the tool list.

Grants apply to all approved clients for one workspace per account. Changing the workspace replaces the previous grant. Disable access in Markup to block subsequent tool calls. Revoke client authorisations in WorkOS too if you no longer trust a client.

Reading exposes Markdown titles and bodies. Graph access exposes titles, IDs and links. Linking edits the source note. Writing can create notes and replace text when the submitted original matches the stored copy. Save local drafts before asking an assistant to edit them. Profile access exposes your name and email. Account security, deletion, publishing, local-only documents, PDF files and PostgreSQL storage are outside these tools.
