# Visitor map Worker

Backend for the visitor map on jyuyangma.github.io. For each city it stores Cloudflare's approximate location and a visit count. It never stores IP addresses.

## Deploy

From this folder (needs Node.js and a free Cloudflare account):

```sh
npx wrangler login
npx wrangler deploy
```

The first deploy creates the D1 database `visitor-map` and writes its id into `wrangler.jsonc`; commit that change. The table is created on the first request.

Check it at `https://visitor-map.<your-subdomain>.workers.dev/points`.

## Everyday use

- Skip your own visits: open `https://jyuyangma.github.io/visitor-map.html?owner=1` once in each browser you use (`?owner=0` undoes it).
- Visits by country:

  ```sh
  npx wrangler d1 execute visitor-map --remote --command "SELECT country, SUM(visits) AS visits FROM places GROUP BY country ORDER BY visits DESC"
  ```
