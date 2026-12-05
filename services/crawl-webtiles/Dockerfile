# Dungeon Crawl Stone Soup WebTiles server (official Tornado webserver + native crawl binary).
# Runs as a separate service next to the hub; the hub only embeds it in an iframe.
FROM ubuntu:24.04 AS build

ARG CRAWL_VERSION=0.34.1
RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      build-essential git ca-certificates libncursesw5-dev bison flex liblua5.4-dev \
      libsqlite3-dev libz-dev libpng-dev pkg-config python3 python3-yaml binutils-gold \
  && rm -rf /var/lib/apt/lists/*

RUN git clone --depth 1 --branch "${CRAWL_VERSION}" https://github.com/crawl/crawl.git /crawl
WORKDIR /crawl/crawl-ref/source
# USE_DGAMELAUNCH=y: no wizmode for normal users, lobby shows milestones/locations.
RUN make -j"$(nproc)" WEBTILES=y USE_DGAMELAUNCH=y NO_LUAJIT=y \
  && strip crawl

FROM ubuntu:24.04

RUN apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      python3 python3-tornado python3-yaml libncursesw6 liblua5.4-0 libsqlite3-0 zlib1g \
      locales-all tini \
  && rm -rf /var/lib/apt/lists/* \
  && useradd --system --home /data --shell /usr/sbin/nologin crawl

ARG CRAWL_VERSION=0.34.1
ENV LANG=C.UTF-8 LC_ALL=C.UTF-8
WORKDIR /crawl/crawl-ref/source
COPY --from=build /crawl/crawl-ref/source/crawl ./crawl
COPY --from=build /crawl/crawl-ref/source/dat ./dat
# crawl looks for docs/ and settings/ one level above the source dir when run in-tree.
COPY --from=build /crawl/crawl-ref/docs ../docs
COPY --from=build /crawl/crawl-ref/settings ../settings
COPY --from=build /crawl/crawl-ref/source/webserver ./webserver

# Hub configuration: our game list replaces the in-repo one, config overrides are appended.
RUN rm -f webserver/games.d/*.yaml
COPY games.yaml webserver/games.d/hub.yaml
COPY config-hub.py /tmp/config-hub.py
COPY init-player.sh /usr/local/bin/crawl-init-player
COPY hub_patch.py webserver/webtiles/hub_patch.py
RUN cat /tmp/config-hub.py >> webserver/config.py && rm /tmp/config-hub.py \
  && sed -i "s/@CRAWL_VERSION@/${CRAWL_VERSION}/" webserver/games.d/hub.yaml \
  && sed -i "s/^\( *\)gzip=config.get('use_gzip'), \*\*settings)$/&\n    import webtiles.hub_patch; webtiles.hub_patch.install(application)/" webserver/webtiles/server.py \
  && grep -q "hub_patch.install(application)" webserver/webtiles/server.py \
  && chmod 755 /usr/local/bin/crawl-init-player \
  && mkdir -p /data && chown crawl:crawl /data

USER crawl
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["python3", "webserver/server.py"]
