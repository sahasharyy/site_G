# Запуск магазину на сервері

Від чистого сервера до робочого сайту з HTTPS — один скрипт, `deploy/install.sh`.
Він же оновлює сайт пізніше. Кожен запуск у CI проходить на чистій машині
(завдання «Deploy rehearsal»), тож скрипт перевірено, а не лише написано.

## Що буде на сервері

```
Інтернет ──► 80/443 ── Caddy (HTTPS, сертифікат Let's Encrypt, оновлюється сам)
                          │
                          ▼
                       сайт (Next.js) ──► PostgreSQL   ┐ лише всередині сервера,
                          │                            │ ззовні недоступні
                          └─────────────► Meilisearch  ┘
```

- **Фаєрвол:** назовні відкриті лише SSH, HTTP (переадресовує на HTTPS) і HTTPS.
  Порт самого сайту (3000) не опублікований взагалі: Docker обходить фаєрвол
  для опублікованих портів, тому закрито на рівні Docker.
- **Оновлення безпеки системи** встановлюються автоматично.
- **Щоночі о 03:30** — резервна копія бази: знімок, пробне відновлення, і (якщо
  налаштовано) зашифрована копія в сховище іншого провайдера.
- **Щодня о 04:30** — видалення персональних даних заявок, старших за термін
  зберігання (365 днів за замовчуванням).
- **Секрети** (паролі бази й пошуку, ключ сесій) генеруються на самому сервері,
  лежать у `.env`, який може читати лише root, і більше ніде не існують.

## Що потрібно підготувати

| Що | Навіщо | Приклад |
|---|---|---|
| Сервер (VPS) | Ubuntu 24.04 або Debian 12, 2 ядра, 4 ГБ пам'яті, 40 ГБ диска | будь-який хостинг з VPS |
| Домен | адреса сайту | `shop.example.ua` |
| Обліковий запис [Resend](https://resend.com) | надсилання листів із заявками | безкоштовного тарифу вистачає |
| Сховище S3 в **іншого** провайдера | резервні копії поза сервером | Cloudflare R2, Backblaze B2 |

Сервер з 2 ГБ пам'яті теж підійде: скрипт сам додасть файл підкачки для збирання.

## Крок за кроком

### 1. Домен
У панелі реєстратора домену створіть запис **A**: `shop.example.ua` → IP-адреса
сервера. Зачекайте, поки він запрацює (`ping shop.example.ua` показує IP сервера).
Без цього сертифікат HTTPS не видасться.

### 2. Код на сервер
Репозиторій приватний, тож серверу потрібен ключ лише для читання:

```bash
ssh root@<IP-сервера>
ssh-keygen -t ed25519 -f ~/.ssh/geberit_deploy -N ""
cat ~/.ssh/geberit_deploy.pub
```

Додайте цей ключ на GitHub: репозиторій → Settings → Deploy keys → Add deploy key
(**без** «Allow write access»). Потім:

```bash
GIT_SSH_COMMAND="ssh -i ~/.ssh/geberit_deploy" \
  git clone git@github.com:sahasharyy/site_G.git /opt/geberit
cd /opt/geberit
git config core.sshCommand "ssh -i ~/.ssh/geberit_deploy"
```

### 3. Встановлення

```bash
cd /opt/geberit/webapp
sudo DOMAIN=shop.example.ua MANAGER_EMAIL=sales@example.ua deploy/install.sh
```

10–15 хвилин. Наприкінці скрипт покаже адресу адмінки, ім'я та **пароль
власника — один раз**. Одразу збережіть його в менеджері паролів.

### 4. Пошта
Без цього заявки зберігаються і видні в адмінці, але **листи не надходять**
(сайт попереджає про це в журналі під час запуску).

1. У Resend додайте свій домен і внесіть DNS-записи, які він покаже.
2. Створіть API-ключ (Sending access).
3. На сервері: `sudo nano /opt/geberit/webapp/.env` → `RESEND_API_KEY="re_..."`.
   За потреби змініть `MAIL_FROM` — адреса має бути на підтвердженому домені.
4. `sudo deploy/install.sh` — застосує зміни.

### 5. Резервні копії поза сервером
На **своєму комп'ютері** (не на сервері), у теці проєкту:

```bash
npm run backup:keygen -- ~/geberit-keys
```

- `backup-private.pem` — **лише у вас**: менеджер паролів + флешка в сейфі.
  Загубите — жодну копію вже не прочитати.
- `backup-public.pem` — скопіюйте на сервер:
  `scp ~/geberit-keys/backup-public.pem root@<IP>:/opt/geberit/webapp/`

У сховищі створіть бакет, правило «видаляти об'єкти старші за 30 днів» і ключ
доступу **лише із записом** (Object Write). Впишіть у `.env`:

```
BACKUP_S3_ENDPOINT="https://<account>.r2.cloudflarestorage.com"
BACKUP_S3_BUCKET="geberit-backups"
BACKUP_S3_ACCESS_KEY_ID="..."
BACKUP_S3_SECRET_ACCESS_KEY="..."
```

і перевірте вручну: `cd /opt/geberit/webapp && sudo docker compose run --rm backup`
— у кінці має бути `✓ off the server: …`.

### 6. Перший вхід в адмінку
1. `https://shop.example.ua/admin` → увійти → **Користувачі** → змініть пароль.
2. **Налаштування** → курс EUR (зараз стоїть тимчасові 45.00).
3. **Імпорт** → завантажте прайс.
4. За бажанням: Sentry, GA4, Search Console — змінні в `.env`, опис у
   головному README, розділ «Monitoring and backups».

## Щоденна робота

| Задача | Команда (у `/opt/geberit/webapp`) |
|---|---|
| Оновити сайт | `sudo git pull && sudo deploy/install.sh` |
| Стан сервісів | `sudo docker compose ps` |
| Журнал сайту | `sudo docker compose logs --tail 200 web` |
| Коли була остання копія | `systemctl list-timers 'geberit-*'` |
| Копія вручну | `sudo docker compose run --rm backup` |
| Доступ адміністратора до бази (лише читання) | `sudo docker compose run --rm migrate npm run db:readonly-role` |

**Оновлення** завжди спочатку робить резервну копію і лише потім щось змінює.

### Відновлення з копії поза сервером
На своєму комп'ютері: завантажте `.enc` зі сховища, розшифруйте

```bash
npm run backup:decrypt -- ~/geberit-keys/backup-private.pem geberit-….dump.enc restored.dump
```

і відновіть на сервері:

```bash
scp restored.dump root@<IP>:/tmp/
cd /opt/geberit/webapp
sudo docker compose stop web
sudo docker compose cp /tmp/restored.dump db:/tmp/restored.dump
sudo docker compose exec db pg_restore --clean --if-exists -U geberit -d geberit /tmp/restored.dump
sudo docker compose run --rm migrate   # міграції й пошуковий індекс
sudo docker compose up -d web
```

Раз на квартал варто зробити це на тестовому сервері — тоді в день біди це
буде знайома процедура, а не вперше.

## Якщо щось пішло не так

- **«https://… did not answer»** — найчастіше DNS ще не вказує на сервер.
  Перевірте `ping`, потім `sudo docker compose logs proxy`.
- **Попередження `[startup]`** у кінці встановлення — щось не так у `.env`;
  речення пояснює, що саме. Виправте й запустіть `deploy/install.sh` ще раз.
- **Скрипт можна запускати повторно** скільки завгодно: він нічого не
  створює вдруге й не змінює вже згенеровані секрети.
