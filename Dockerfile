FROM golang:1.27.5-bookworm AS build
WORKDIR /src
ENV CGO_ENABLED=0
COPY go.mod go.sum ./
RUN go mod download && go mod verify
COPY . .
RUN go test ./... && go build -trimpath -ldflags="-s -w" -o /out/tiempo .
RUN mkdir /data && touch /data/.keep

FROM scratch
COPY THIRD_PARTY.txt /THIRD_PARTY.txt
COPY --from=build /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/
COPY --from=build --chown=1000:1000 /data /data
COPY --from=build /out/tiempo /tiempo
ENV IN_CONTAINER=1 DB_PATH=/data/tiempo.sqlite PORT=8787
USER 1000:1000
EXPOSE 8787
ENTRYPOINT ["/tiempo"]
