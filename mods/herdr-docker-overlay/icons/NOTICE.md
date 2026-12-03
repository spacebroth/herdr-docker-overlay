# Icon notices

## The Docker whale and the Compose mark

`docker.svg` and `compose.svg` are drawn by hand for this mod: the whale from Simple Icons
(CC0), the Compose mark redrawn from the shape Docker Compose uses (the compose glyph is
Docker's, used here to label a Compose project). Brands are their owners' trademarks.

## Container brands

`brand-*.svg` are Simple Icons (<https://simpleicons.org>), CC0 1.0. They show a container's
image, chosen by `icons.js` from the image name: Docker, PostgreSQL, Redis, MongoDB, MySQL,
Nginx, MinIO, RabbitMQ, Kafka, Elasticsearch, ClickHouse, Traefik, Portainer. An image with no
mark of its own gets the whale.

## The rest

`chevron-*`, `search`, `refresh`, `play`, `stop`, `restart`, `trash`, `terminal`, `logs`,
`ports`, `cpu`, `copy`, `close` are Lucide-style line icons drawn for this mod (16×16 grid,
1.4–1.5 stroke, `currentColor`), so they take the theme's text colour.

The five `status-*` marks are PyCharm's container dots redrawn as SVGs: a filled green dot for
running (`#62B543`), a grey ring for stopped (`#9AA7B0`), a filled red dot for a failure
(`#E05555`), amber for paused (`#E0A030`) and restarting. They are drawn, not copied: the
shapes and sizes are the same idea, the files are this mod's own.

Every file here carries its colour in a `fill` or a `stroke`. A shape with neither inherits
`#000000` and disappears on a dark theme, which `icons.test.mjs` checks for.

Licences: CC0 1.0 for Simple Icons; Lucide is ISC. Trademark rights are not granted by
either.
