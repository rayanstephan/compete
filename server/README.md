# Online play server

A small relay on Cloudflare's free plan. Each match is one room, found by a six-character code. The person who makes the room runs the match on their own device, and the server passes everyone's controls and the match state between them. If that device drops out, the server hands the match to the next one.

- **Private by design:** no accounts, no chat, no typed text. Names come from a fixed list, and the server refuses anything that looks like a sentence. Devices never see each other's internet address. Nothing is stored except the open room, which is deleted when it empties, or five minutes after the last person drops out.
- **Free plan:** eight devices use about 3 to 4 hours of play a day, and two devices far more. Past the daily limit, online play stops until midnight UTC. Single player is unaffected.
- Only pages listed under `ORIGINS` in `wrangler.jsonc` can use it.

## Turn it on

1. In Cloudflare, open **Workers & Pages**, then **Create application**, choose **GitHub** and pick the `compete` repository. Keep the name `compete` and every other setting, then **Save and Deploy**. Later changes on `main` deploy by themselves.
2. Put the address it gives you (`https://compete.<your subdomain>.workers.dev`) in `src/net/config.js`. The "Play with friends" button then appears.

The subdomain is visible to anyone who opens the game, so choose one without a surname (**Workers & Pages**, **Change** next to **Your subdomain**).

## Work on it

```
npx wrangler dev --var LOCAL:yes     # server on http://localhost:8787
npm start                            # game on http://localhost:8080
node tools/room-check.mjs            # checks the running server from the outside
```

Then open `http://localhost:8080/?server=http://localhost:8787` in two windows. Raise `VERSION` in `src/net/protocol.js` when older copies of the game could no longer play with newer ones.
