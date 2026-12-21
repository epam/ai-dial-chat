# Индекс метаданных conversations в PostgreSQL (вариант A)

**Статус:** предложение. Ничего из описанного не реализовано.
**Обновлено:** 2026-11-27
**Компоненты:** `apps/chat-api`, PostgreSQL (новый, опциональный), DIAL Core (без изменений), фронтенд Chat (только фаза 3)
**Область:** список conversations пользователя: отображаемые имена, сортировка, пагинация и поиск
**Альтернатива:** [вариант B: отдельный сервис conversations](./conversation-service-design.ru.md)

[Исходники диаграмм и перегенерация](./conversation-index-diagrams/README.md) · [English version](./conversation-index-design.md)

## 1. Решение

DIAL Core остаётся единственным хранилищем тел conversations и единственным, кто решает вопросы доступа. chat-api добавляет опциональный индекс в PostgreSQL. Для каждого conversation в нём лежат поля, которые нужны списку и которые листинг метаданных Core вернуть не может: отображаемое имя, deployment, время последней активности и несколько флагов.

- chat-api пишет строку индекса после каждой своей записи conversation.
- Каждый бакет в фоне сверяется с Core.
- Собственные conversations пользователя отдаются из индекса.
- Публичные и расшаренные conversations по-прежнему листит Core, потому что только он решает, кому их видно. Индекс подставляет им заголовки.

Если база не настроена, chat-api работает в точности как сейчас.

## 2. Цели и не-цели

Цели:

- Отдавать список собственных conversations, не обходя все страницы метаданных Core и не читая тела.
- Для каждого conversation показывать имя из тела (`name`), в том числе после переименования. Для собственных conversations не нужен лишний запрос из-за `isTitlePending`.
- Сортировать по `lastActivityDate` самого conversation, а не по `updatedAt` блоба в Core.
- Пагинировать по активности настоящим курсором и искать по заголовкам собственных conversations (фаза 3).
- Хранить заголовки расшаренных и публичных conversations в кэше, который переживает рестарт и общий для всех подов.
- Позволить новым conversations жить по пути без заголовка (фаза 4), чтобы переименование никогда не меняло путь.

Не-цели:

- Перенос тел conversations из Core. Открытие, сохранение и стриминг не меняются.
- Изменение шаринга, публикаций, move и copy. Это остаются операции Core, индекс только догоняет их.
- Conversations проектов (`projects/…/conversations/`), которые живут внутри ресурса PROJECT в Core. У них та же проблема с заголовками, и позже они могут переиспользовать этот дизайн.
- Хранение текста сообщений. Полнотекстовый поиск по сообщениям вне рамок; см. вариант B.

## 3. Текущее состояние

### 3.1 Что возвращает листинг метаданных Core

Core хранит conversation как один ресурс своего общего `ResourceService` (`ai-dial-core`: `storage/src/main/java/com/epam/aidial/core/storage/service/ResourceService.java`):

- тело — JSON, сжатый gzip, в blob-хранилище;
- `etag`, `createdAt`, `updatedAt` и `author` — метаданные блоба;
- запись сначала попадает в Redis и доезжает до S3 через отложенную синхронизацию (по умолчанию `syncDelay` 120 с, `syncPeriod` 60 с).

`GET /v1/metadata/conversations/{bucket}/{path}?recursive=true&limit=…&token=…` отдаёт на каждый элемент только то, что есть в ключе блоба и его метаданных (`storageToResourceMetadata` в том же файле): `name` (последний сегмент пути), `parentPath`, `bucket`, `url`, `nodeType`, `resourceType`, `permissions`, `sharedBy`/`sharedWith`, `createdAt`, `updatedAt` и `author`.

- Ни `etag`, ни чего-либо из тела в ответе нет.
- Список расшаренного (`POST /v1/ops/resource/share/list`) не отдаёт даже `updatedAt`.
- Страница содержит не больше 1000 элементов и упорядочена по ключу, а не по активности.

Поля, которые список реально показывает (отображаемое имя, модель и последняя активность), есть только в теле.

### 3.2 Как chat-api это обходит

![Текущий листинг](./conversation-index-diagrams/01-current-listing.svg)

_Исходник: [`conversation-index-diagrams/01-current-listing.mmd`](./conversation-index-diagrams/01-current-listing.mmd)_

- **Заголовок зашит в путь.** Новые conversations сохраняются как `{deploymentKey}__{title}`, а суффикс `__{uuid}` разрешает коллизии. `getConversationTitleFromName` в [`conversation.utils.ts`](../../apps/chat-api/src/conversations/utils/conversation.utils.ts) разбирает путь обратно, с отдельной логикой для версионированных id application deployment. Deployment вытаскивается из пути так же. Заголовок в пути обрезается под лимит имени файла (`getConversationTitleMaxBytes`).
- **Переименование не двигает файл.** `PATCH /api/v1/conversations` записывает в тело только `name` и `llmNamingDone` (`renameConversation` в [`conversation-lifecycle.service.ts`](../../apps/chat-api/src/conversations/lifecycle/conversation-lifecycle.service.ts)), а в пути остаётся старый заголовок. Duplicate явно предпочитает `name` из тела заголовку из пути.
- **Поэтому список не может доверять пути.** Без пагинации `GET /api/v1/conversations/list` ([`conversation-listing.service.ts`](../../apps/chat-api/src/conversations/listing/conversation-listing.service.ts)) на каждый запрос делает всё это:
  - проходит все страницы пользовательского и публичного бакетов;
  - запрашивает список «shared with me»;
  - читает три файла клиентских данных в `.client_data/`: пины, просмотренные id и базовую линию прочтения;
  - склеивает всё и сортирует по `updatedAt` в памяти.
- **Неизвестный заголовок стоит чтения тела.** Элементы с неизвестным в кэше заголовком приходят с `isTitlePending`. Клиент добирает их через `POST /api/v1/conversations/titles` (или его стрим), а тот читает из Core тела целиком: не больше 25 id за вызов и не больше 25 параллельных чтений на под ([`conversation-title-cache.service.ts`](../../apps/chat-api/src/conversations/listing/conversation-title-cache.service.ts)). Кэш живёт в памяти процесса: TTL 5 минут, не больше 5000 записей.
- **Явная пагинация не по активности.** С `limit` и `nextToken` chat-api отдаёт по одной странице Core на бакет в порядке ключей. Поэтому клиент запрашивает список целиком.
- **Сортировка по `updatedAt` из Core.** Он меняется при любой записи, включая переименование через LLM. У расшаренных элементов его нет, и они уходят в конец. У опубликованной копии это время копирования.

### 3.3 Кто пишет в обход chat-api

- `dial-scheduler` пишет каждый запуск от имени пользователя через `PUT /v1/conversations/{bucket}/.scheduler/{scheduleId}/…/{deployment}__{name}__{runId}` (`dial-scheduler`: `src/lib/clients/dial_client.py`, `src/worker/conversation.py`).
- Сам Core создаёт публичную копию, когда администратор одобряет публикацию в DIAL Admin.
- Любые другие клиенты API `/v1/conversations` в Core, включая старые релизы Chat.

Ленты изменений по всем бакетам для внешнего сервиса в Core нет: `POST /v1/ops/resource/subscribe` работает только с токеном вызывающего и только по названным ресурсам. Поэтому индексу недостаточно слушать, ему нужна сверка.

## 4. Архитектура

![Общая архитектура](./conversation-index-diagrams/02-high-level-architecture.svg)

_Исходник: [`conversation-index-diagrams/02-high-level-architecture.mmd`](./conversation-index-diagrams/02-high-level-architecture.mmd)_

- **Порт ConversationRepository (фаза 0).** Каждый вызов chat-api, который читает или пишет conversation через Core, идёт через один порт с реализацией поверх Core. Сейчас [`conversation-persistence.port.ts`](../../apps/chat-api/src/conversations/conversation-persistence.port.ts) покрывает только генерацию и naming, а `listing/` и `lifecycle/` вызывают SDK напрямую. В этот порт встраивается запись в индекс, и это тот же шов, который нужен варианту B.
- **Модуль ConversationIndex.** Владеет пулом PostgreSQL, запросами ниже и circuit breaker'ом. Регистрируется, только если задан `CONVERSATION_INDEX_DATABASE_URL`.
- **Reconciler.** Работает в каждом поде chat-api. Аренда на бакет в PostgreSQL гарантирует, что конкретный бакет в каждый момент сверяет только один под.
- **Core не трогаем.** Фазам 0–3 изменения в Core не нужны.

chat-api по-прежнему масштабируется горизонтально, но получает первую зависимость с состоянием: сейчас у него нет ни базы, ни Redis, а сессия живёт в зашифрованной cookie. Поэтому индекс опционален, и на любом пути есть откат к сегодняшнему поведению.

## 5. Модель данных

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE conversation_index (
  id               text        PRIMARY KEY, -- Core resource URL as Core returns it: conversations/{bucket}/{path}
  bucket           text        NOT NULL,    -- bucket segment of the URL; 'public' for public copies
  folder_path      text        NOT NULL,    -- decoded parent path inside the bucket, '' at the root
  title            text        NOT NULL,    -- body.name, falling back to the path title
  deployment_id    text,                    -- body.model.id
  last_activity_at timestamptz NOT NULL,    -- body.lastActivityDate, falling back to Core updatedAt
  flags            jsonb       NOT NULL DEFAULT '{}', -- llmNamingDone, scheduled-task run, ...
  core_updated_at  bigint      NOT NULL,    -- Core updatedAt (ms) of the indexed version
  core_etag        text,                    -- known after a write or a single read
  indexed_at       timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX conversation_index_recent ON conversation_index (bucket, last_activity_at DESC, id DESC);
CREATE INDEX conversation_index_folder ON conversation_index (bucket, folder_path);
CREATE INDEX conversation_index_title  ON conversation_index USING gin (title gin_trgm_ops);

CREATE TABLE bucket_index_state (
  bucket             text        PRIMARY KEY,
  status             text        NOT NULL,                -- pending | indexed
  last_reconciled_at timestamptz,                         -- start time of the last complete reconcile
  lease_until        timestamptz NOT NULL DEFAULT 'epoch',
  lease_owner        text
);
```

Каждая запись — upsert с защитой, поэтому старая версия никогда не затирает новую, какой бы под ни писал последним:

```sql
INSERT INTO conversation_index AS c
  (id, bucket, folder_path, title, deployment_id, last_activity_at, flags, core_updated_at, core_etag)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (id) DO UPDATE SET
  folder_path      = EXCLUDED.folder_path,
  title            = EXCLUDED.title,
  deployment_id    = EXCLUDED.deployment_id,
  last_activity_at = EXCLUDED.last_activity_at,
  flags            = EXCLUDED.flags,
  core_updated_at  = EXCLUDED.core_updated_at,
  core_etag        = EXCLUDED.core_etag,
  indexed_at       = now()
WHERE c.core_updated_at <= EXCLUDED.core_updated_at;
```

- **Одна строка на URL в Core**, независимо от того, чей запрос её записал. Строка расшаренного conversation описывает conversation владельца в версии `core_updated_at` и корректна, кто бы её ни проиндексировал.
- **Текста сообщений нет.** Строка занимает несколько сотен байт. По оценке, миллион conversations вместе с индексами — порядка гигабайта.
- **Пины, просмотренные id и состояние прочтения остаются в файлах Core.** Если перенести их в таблицы, PostgreSQL станет для них источником правды. Это отдельное решение (раздел 15).

## 6. Путь записи

![Путь записи](./conversation-index-diagrams/03-write-path.svg)

_Исходник: [`conversation-index-diagrams/03-write-path.mmd`](./conversation-index-diagrams/03-write-path.mmd)_

Через порт репозитория идёт каждый путь chat-api, который пишет conversation: создание, сохранение, условное сохранение, переименование, duplicate, удаление, пакетное удаление и записи фоновой генерации. После ответа Core `200` порт делает upsert строки из только что записанного тела и метаданных, которые вернул Core. `PUT` в Core отвечает метаданными ресурса, включая `etag` и `updatedAt`. Удаление убирает строку.

- Запись в индекс идёт после записи в Core и на ответ не влияет: сбой индекса считается в метриках и пишется в лог, но клиенту не возвращается. Строку чинит следующая сверка бакета.
- `412` от Core индекс не трогает. Существующая логика повторов (`updateConversation`, `CONDITIONAL_WRITE_ATTEMPTS`) не меняется.
- Move или copy, которые chat-api делает через Core, записывают строки для целевых URL и удаляют исходные. Всё остальное подхватит сверка.

## 7. Путь чтения списка

![Путь чтения](./conversation-index-diagrams/04-list-read-path.svg)

_Исходник: [`conversation-index-diagrams/04-list-read-path.mmd`](./conversation-index-diagrams/04-list-read-path.mmd)_

### 7.1 Фаза 2: тот же ответ, другой источник

`GET /api/v1/conversations/list` сохраняет форму ответа. Для бакета в состоянии `indexed`:

- **Собственные conversations:** `SELECT … WHERE bucket = $sessionBucket` заменяет все страницы пользовательского бакета и все чтения тел ради заголовков.
- **Публичные и расшаренные conversations:** Core листит их ровно как сейчас, а заголовки берутся из индекса по `id = ANY($urlsCoreReturned)`. Промахи сохраняют `isTitlePending`. Когда `POST /conversations/titles` разрешает промах, chat-api делает upsert, так что каждая версия читается из Core один раз на всё развёртывание.
- **Пины, просмотренные id и базовая линия прочтения:** читаются из файлов Core, как сейчас.
- **Устаревание:** если `last_reconciled_at` старше `CONVERSATION_INDEX_RECONCILE_INTERVAL_MS`, после ответа ставится в очередь сверка.

Для бакета, который ещё не проиндексирован, и пока circuit breaker открыт, запрос идёт по сегодняшнему пути и ставит в очередь первичное заполнение.

### 7.2 Фаза 3: курсорная пагинация и поиск

Новый, аддитивный контракт пагинирует собственный бакет по активности, например `GET /api/v1/conversations/list?scope=own&limit=50&cursor=…&q=…`:

```sql
SELECT id, title, deployment_id, last_activity_at, flags
FROM conversation_index
WHERE bucket = $1
  AND ($2::timestamptz IS NULL OR (last_activity_at, id) < ($2, $3))
  AND ($4::text IS NULL OR title ILIKE '%' || $4 || '%')  -- $4 with %, _ and \ escaped
ORDER BY last_activity_at DESC, id DESC
LIMIT $5;
```

- Курсор — непрозрачная подписанная пара `(last_activity_at, id)` последней строки.
- Публичные и расшаренные conversations возвращаются отдельными списками: Core не умеет ни сортировать, ни пагинировать их по активности.
- В эту фазу входит изменение фронтенда: постепенная подгрузка сайдбара и поиск на сервере.

### 7.3 Правила доступа

- Строки отдаются только двумя способами:
  - по `bucket`, равному бакету сессии, который chat-api получает от Core `/v1/bucket` при входе;
  - по `id = ANY(…)` среди URL, которые Core вернул этому пользователю в этом же запросе.
- Ни один запрос не листит строки по чужому бакету или по `bucket = 'public'`. Какие публичные папки видит пользователь, решают правила публикаций в Core.
- Индекс никогда не даёт доступа к телу. Открытие conversation всегда идёт в Core с токеном пользователя.

## 8. Сверка и первичное заполнение

![Сверка](./conversation-index-diagrams/05-reconcile.svg)

_Исходник: [`conversation-index-diagrams/05-reconcile.mmd`](./conversation-index-diagrams/05-reconcile.mmd)_

Сверка приводит индекс в соответствие с тем, что Core хранит для одного бакета. Она запускается:

- при первом запросе списка для бакета (первичное заполнение, статус `pending`);
- когда `last_reconciled_at` старше интервала сверки (по умолчанию 10 минут, подбирается);
- для одного conversation, когда chat-api получает событие ресурса Core для conversation, на который подписан.

Шаги:

1. Взять аренду: `UPDATE bucket_index_state SET lease_until = now() + interval, lease_owner = $pod WHERE bucket = $1 AND lease_until < now()`. Ноль строк значит, что аренду уже держит другой под.
2. Запомнить `listingStartedAt` и пройти все страницы метаданных бакета в Core с токеном пользователя.
3. Сравнить со строками бакета по URL и `updatedAt`.
4. Прочитать тела новых и изменившихся conversations через тот же ограничитель чтений, что использует кэш заголовков, и сделать upsert.
5. Удалить строки, которых Core больше не отдаёт **и** которые проиндексированы раньше `listingStartedAt`, чтобы не потерять conversation, созданный во время листинга:

   ```sql
   DELETE FROM conversation_index
   WHERE bucket = $1 AND NOT (id = ANY($2)) AND indexed_at < $3;
   ```

6. Выставить `status = 'indexed'` и `last_reconciled_at = listingStartedAt`, затем освободить аренду.

Ограничения:

- **Сервисной учётки нет.** У chat-api нет учётной записи, которая может читать любой бакет, поэтому сверка идёт с токеном пользователя, чей запрос её запустил. Если токен истёк посередине, прогон останавливается. Уже записанные строки остаются корректными, и следующий запрос продолжит.
- **Первый заход без изменений.** Первый заход пользователя после включения идёт по сегодняшнему пути и такой же медленный, как сейчас. Он запускает первичное заполнение, а второй заход уже обслуживается из индекса.
- **Записи в обход chat-api запаздывают.** Conversation, записанный планировщиком, одобрением публикации или другим клиентом, появляется в пределах одного интервала сверки, или раньше, если на него есть подписка.

## 9. Отображаемое имя независимо от пути

![Стабильный путь](./conversation-index-diagrams/06-stable-path.svg)

_Исходник: [`conversation-index-diagrams/06-stable-path.mmd`](./conversation-index-diagrams/06-stable-path.mmd)_

Сейчас заголовок живёт в двух местах, в пути и в теле, и список верит пути. С индексом единственным заголовком становится `name` из тела, и пути он больше не нужен. Поэтому в фазе 4 новые conversations сохраняются по пути `{deploymentKey}__{uuid}`:

- Переименование записывает тело и строку, а путь не меняется никогда. Ссылки, доступы шаринга, публикации, пины и состояние прочтения, которые хранят URL, остаются рабочими.
- Заголовок больше не обрезается под лимит имени файла.
- Существующие conversations сохраняют свои пути. Массовый move не нужен.

Предусловия, все за пределами фаз 0–3:

- **Индекс обязателен во всех развёртываниях.** Без него conversation со стабильным путём показывается как `{deployment}__{uuid}`, пока не прочитано тело. Это сегодняшний путь с `isTitlePending`: корректно, но медленно.
- **Сначала переходят те, кто разбирает путь.** Каждый, кто берёт заголовок из пути, должен вместо этого читать `name` из тела или индекс:
  - `dial-scheduler`, у которого последний сегмент — `{deployment}__{name}__{runId}`;
  - списки ассетов в DIAL Admin, которые режут путь по `__` (`ai-dial-admin-frontend`: `BaseAssetList.tsx`; локальный checkout от 2026-05-20, нужно перепроверить);
  - старые релизы Chat, которые ещё используются.

## 10. Конфигурация и деградация

Предлагаемые переменные окружения. При реализации их нужно добавить в `apps/chat-api/README.md` и `apps/chat-api/.env.template`.

| Переменная                                 | По умолчанию | Смысл                                                                                                    |
| ------------------------------------------ | ------------ | -------------------------------------------------------------------------------------------------------- |
| `CONVERSATION_INDEX_DATABASE_URL`          | не задана    | строка подключения к PostgreSQL; если не задана, индекс выключен                                         |
| `CONVERSATION_INDEX_MODE`                  | `off`        | `off`, `write` (только запись и заполнение), `shadow` (плюс сравнение ответов), `on` (отдача из индекса) |
| `CONVERSATION_INDEX_RECONCILE_INTERVAL_MS` | `600000`     | возраст, после которого запрос списка ставит сверку в очередь                                            |
| `CONVERSATION_INDEX_POOL_MAX`              | `10`         | соединений на под                                                                                        |

- **Миграции схемы** запускаются при старте под advisory lock или отдельной задачей. Инструмент пока не выбран (раздел 15).
- **Circuit breaker** открывается после серии ошибок PostgreSQL. Пока он открыт, чтения идут по сегодняшнему пути, а записи пропускают индекс. Недоступность PostgreSQL никогда не доходит до пользователя.
- **Health:** индекс не входит в readiness probe, его состояние отдаётся метрикой.

## 11. Безопасность и приватность

- Заголовки — пользовательский контент и могут содержать персональные данные. На таблицу распространяются те же политики хранения, удаления и шифрования на диске, что и на хранилище Core. Строки пользователя удаляются, когда сверка видит пустой бакет; явный путь «удалить мои данные» — открытый вопрос.
- Текст сообщений не хранится.
- Заголовки и URL никогда не пишутся в логи; в логах только хэши бакетов.
- База доступна только chat-api. Учётные данные приходят из окружения и проверяются при старте, как остальные домены в `apps/chat-api/src/config/env`.
- Правила доступа описаны в разделе 7.3, на каждое правило есть unit-тест.

## 12. Наблюдаемость

- `conversation_list_source{source=index|core|fallback}` и латентность списка по источнику.
- `conversation_index_write_failed_total` и `conversation_index_circuit_open`.
- Длительность сверки, число полученных из листинга и изменившихся элементов, прочитанных тел, удалённых строк и конфликтов аренды.
- Отставание индекса: распределение `now() - last_reconciled_at` по активным бакетам.
- В режиме `shadow`: `conversation_index_shadow_mismatch_total{kind=missing|extra|title|order}`.

## 13. Внедрение

| Фаза  | Содержание                                                                                   | Критерий выхода                                    |
| ----- | -------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| 0     | Порт репозитория перед каждым вызовом Core для conversations; поведение не меняется          | Тесты зелёные; вызовов Core в обход порта нет      |
| 1     | Модуль индекса, запись, первичное заполнение, сверка; `mode=write`, затем `shadow`           | Доля расхождений ниже согласованного порога неделю |
| 2     | Собственный бакет и заголовки из индекса, `mode=on`, по одному окружению                     | p95 списка ниже сегодняшнего; количество совпадает |
| 3     | Курсорная пагинация и поиск по заголовкам; постепенная подгрузка и серверный поиск на фронте | Одобрение продукта                                 |
| 4     | Стабильные пути для новых conversations; индекс обязателен                                   | Планировщик и Admin читают `name` из тела          |
| Позже | Тот же индекс для conversations проектов                                                     | —                                                  |

## 14. Трудозатраты

Это грубые оценки по объёму затрагиваемого кода, а не замеры:

- Фаза 0: три–пять дней.
- Фазы 1 и 2: две–три недели на одного инженера. Основная часть работы — сверка, первичное заполнение и откаты, а не SQL.
- Фаза 3: одна–две недели вместе с фронтендом.
- Фаза 4: около недели в Chat плюс согласование с командами планировщика и Admin.

## 15. Риски и открытые вопросы

1. **Достаточно ли медленный список, чтобы это делать?** Сначала замерить p95 `GET /api/v1/conversations/list` и распределение числа conversations на пользователя на реальном окружении.
2. **PostgreSQL в каждой инсталляции.** До фазы 4 он опционален, фаза 4 делает его обязательным.
3. **Размер публичного бакета.** Core по-прежнему листит публичные элементы на каждый запрос, и большое публичное пространство сохраняет эту цену. Возможное продолжение — кэшировать публичный листинг на набор ролей.
4. **Устаревание записей в обход chat-api** ограничено интервалом сверки. Приемлемо ли это для запусков scheduled tasks, или chat-api должен индексировать запуск, как только узнаёт о нём?
5. **Время жизни токена и большие бакеты.** Первичное заполнение бакета с десятками тысяч conversations может занять несколько заходов.
6. **Инструмент миграций и SQL-клиент** (`pg` с `node-pg-migrate`, Kysely или Drizzle): решать с командой. Выбор должен подходить под то, как бандлится `chat-api`.
7. **Пины и состояние прочтения в PostgreSQL.** Это убрало бы три чтения файлов на каждый список и гонки при их перезаписи, но сделало бы PostgreSQL их источником правды.
8. **Те, кто разбирает заголовок из пути** (раздел 9), должны перейти до фазы 4.

## 16. Сравнение с вариантом B

|                                     | Вариант A: индекс                    | [Вариант B: сервис](./conversation-service-design.ru.md)        |
| ----------------------------------- | ------------------------------------ | --------------------------------------------------------------- |
| Источник правды                     | Core                                 | PostgreSQL                                                      |
| Изменения в Core                    | Нет                                  | Не нужны, но conversations чата из Core уходят                  |
| Шаринг, публикации, move            | Без изменений                        | Шаринг и move переписываются, публикации идут через мост в Core |
| Отображаемое имя без переноса файла | Да                                   | Да                                                              |
| Пагинация и поиск по заголовкам     | Да                                   | Да                                                              |
| Поиск по сообщениям и аналитика     | Нет                                  | Возможны                                                        |
| Записи в обход chat-api             | Видны после сверки                   | Нужно перенаправить в сервис                                    |
| Операционная цена                   | Опциональный PostgreSQL для chat-api | Новый сервис, PostgreSQL и миграция данных                      |
| Грубая оценка                       | 2–4 недели на фазы 0–2               | MVP 1,5–2 месяца; паритет 3–5 месяцев и больше                  |

## 17. Источники

Прочитано в локальных checkout'ах, против развёртывания не проверялось: Chat `6ad9fb3fa` (2026-11-27), Core `cb6a3e3a7` (2026-10-30), `dial-scheduler` `974c48a` (2026-08-14) и фронтенд Admin `6acd24cff` (2026-05-20, устарел).
