{{/*
The name of a component's resources: `<release>-<component>`, so the owner's command is
`kubectl exec -it deploy/<release>-api -- ...`. Call with (list $ "api").
*/}}
{{- define "toheplay.name" -}}
{{- $root := index . 0 -}}
{{- printf "%s-%s" $root.Release.Name (index . 1) | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{/* The labels a component's pods are selected by. Call with (list $ "api"). */}}
{{- define "toheplay.selectorLabels" -}}
{{- $root := index . 0 -}}
app.kubernetes.io/name: {{ $root.Chart.Name }}
app.kubernetes.io/instance: {{ $root.Release.Name }}
app.kubernetes.io/component: {{ index . 1 }}
{{- end -}}

{{/* Every label of a component's resources. Call with (list $ "api"). */}}
{{- define "toheplay.labels" -}}
{{- $root := index . 0 -}}
{{ include "toheplay.selectorLabels" . }}
app.kubernetes.io/version: {{ $root.Chart.AppVersion | quote }}
app.kubernetes.io/part-of: toheplay
app.kubernetes.io/managed-by: {{ $root.Release.Service }}
helm.sh/chart: {{ printf "%s-%s" $root.Chart.Name $root.Chart.Version | replace "+" "_" }}
{{- end -}}

{{/* An image reference. Call with (list $ "api"). */}}
{{- define "toheplay.image" -}}
{{- $root := index . 0 -}}
{{- $image := index $root.Values.image (index . 1) -}}
{{- $repository := required (printf "image.%s.repository is required" (index . 1)) $image.repository -}}
{{- printf "%s/%s:%s" $root.Values.image.registry $repository (default $root.Chart.AppVersion $image.tag) -}}
{{- end -}}

{{/* The players' host, checked: a DNS name, no scheme, port or path. */}}
{{- define "toheplay.playersHost" -}}
{{- $host := required "playersHost is required: the players' host, such as toheplay.example.com" .Values.playersHost -}}
{{- if not (regexMatch "^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$" $host) -}}
{{- fail "playersHost must be a lower-case DNS name, without scheme, port or path" -}}
{{- end -}}
{{- $host -}}
{{- end -}}

{{/* TOHE_PLAYERS_ORIGIN. */}}
{{- define "toheplay.playersOrigin" -}}
{{- printf "https://%s" (include "toheplay.playersHost" .) -}}
{{- end -}}

{{/*
The known games' ids, from `knownGames` (`id` or `id:saveBytes`, comma-separated), space-separated. Each id is a
manifest id that fits `game-<id>` in one DNS label (Game Contract §3; ADR-0010): kebab-case, at most 58 characters.
*/}}
{{- define "toheplay.gameIds" -}}
{{- $known := required "knownGames is required: the games the API accepts saves for, such as hello" .Values.knownGames -}}
{{- $ids := list -}}
{{- range splitList "," $known -}}
{{- $id := trim (first (splitList ":" .)) -}}
{{- if not (and (regexMatch "^[a-z0-9]+(-[a-z0-9]+)*$" $id) (le (len $id) 58)) -}}
{{- fail (printf "knownGames: %q is not a game id (kebab-case, at most 58 characters)" $id) -}}
{{- end -}}
{{- if has $id $ids -}}
{{- fail (printf "knownGames: %q is listed twice" $id) -}}
{{- end -}}
{{- $ids = append $ids $id -}}
{{- end -}}
{{- join " " $ids -}}
{{- end -}}

{{/*
Each known game's host, space-separated: `game-<id>.<playersHost>`, one level below the players' host, where the hub
frames it (ADR-0010, decision 1).
*/}}
{{- define "toheplay.gameHosts" -}}
{{- $players := include "toheplay.playersHost" . -}}
{{- $hosts := list -}}
{{- range splitList " " (include "toheplay.gameIds" .) -}}
{{- $hosts = append $hosts (printf "game-%s.%s" . $players) -}}
{{- end -}}
{{- join " " $hosts -}}
{{- end -}}

{{/* TOHE_GAME_ORIGINS of the web image: each known game's origin, space-separated, for its `frame-src`. */}}
{{- define "toheplay.gameOrigins" -}}
{{- $origins := list -}}
{{- range splitList " " (include "toheplay.gameHosts" .) -}}
{{- $origins = append $origins (printf "https://%s" .) -}}
{{- end -}}
{{- join " " $origins -}}
{{- end -}}

{{/* Pod settings every pod shares (D6). */}}
{{- define "toheplay.podSecurity" -}}
automountServiceAccountToken: false
enableServiceLinks: false
securityContext:
  runAsNonRoot: true
  runAsUser: 1000
  runAsGroup: 1000
  fsGroup: 1000
  seccompProfile:
    type: RuntimeDefault
{{- with .Values.imagePullSecrets }}
imagePullSecrets:
  {{- range . }}
  - name: {{ . }}
  {{- end }}
{{- end }}
{{- end -}}

{{/* Container settings every container shares (D6). */}}
{{- define "toheplay.containerSecurity" -}}
securityContext:
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  runAsNonRoot: true
  runAsUser: 1000
  runAsGroup: 1000
  capabilities:
    drop:
      - ALL
{{- end -}}

{{/* The database settings of the API and the migration Job: a URL without a password, and PGPASSWORD (D5). */}}
{{- define "toheplay.databaseEnv" -}}
{{- $url := required "database.url is required" .Values.database.url -}}
{{- if not (regexMatch "^postgres(ql)?://" $url) -}}
{{- fail "database.url must be a postgres:// or postgresql:// URL" -}}
{{- end -}}
{{- if regexMatch "^postgres(ql)?://[^/@]*:[^/@]*@" $url -}}
{{- fail "database.url must not hold a password: name a Secret in database.passwordSecret, which becomes PGPASSWORD" -}}
{{- end -}}
- name: DATABASE_URL
  value: {{ $url | quote }}
- name: PGPASSWORD
  valueFrom:
    secretKeyRef:
      name: {{ required "database.passwordSecret.name is required: an existing Secret that holds the database password" .Values.database.passwordSecret.name }}
      key: {{ required "database.passwordSecret.key is required" .Values.database.passwordSecret.key }}
- name: LOG_LEVEL
  value: {{ include "toheplay.logLevel" . | quote }}
{{- end -}}

{{/* LOG_LEVEL, checked. */}}
{{- define "toheplay.logLevel" -}}
{{- if not (has .Values.logLevel (list "fatal" "error" "warn" "info" "debug" "trace" "silent")) -}}
{{- fail "logLevel must be one of fatal, error, warn, info, debug, trace, silent" -}}
{{- end -}}
{{- .Values.logLevel -}}
{{- end -}}

{{/* The egress of the API and the migration Job when networkPolicy.enabled: DNS and the database pods. */}}
{{- define "toheplay.databaseEgress" -}}
{{- $np := .Values.networkPolicy -}}
- to:
    - namespaceSelector:
        matchLabels:
          kubernetes.io/metadata.name: {{ $np.dns.namespace }}
      podSelector:
        matchLabels:
          {{- toYaml $np.dns.podSelector | nindent 10 }}
  ports:
    - port: 53
      protocol: UDP
    - port: 53
      protocol: TCP
- to:
    - namespaceSelector:
        matchLabels:
          kubernetes.io/metadata.name: {{ $np.database.namespace }}
      podSelector:
        matchLabels:
          {{- toYaml $np.database.podSelector | nindent 10 }}
  ports:
    - port: {{ $np.database.port }}
      protocol: TCP
{{- end -}}
