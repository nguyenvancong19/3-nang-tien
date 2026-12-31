# Sao lưu PostgreSQL lúc 23:30 mỗi đêm

Mở PowerShell ở thư mục gốc chứa docker-compose.yml. Docker Desktop cần chạy Linux containers. Dùng cùng tài khoản Windows, Docker context, tên dự án Compose và tệp .env đã dùng để mở ứng dụng. Hai script dùng pg_dump của dịch vụ db, tài khoản postgres và database seafood. Không cần cài riêng PostgreSQL trên Windows.

## 1. Chạy thử trước khi đặt lịch

```powershell
docker compose ps
.\scripts\backup-db.ps1
Get-Content .\backups\postgres\backup.log -Tail 5
```

Thư mục mặc định là backups\postgres, nằm ngoài volume của Docker. Nên chọn ổ vật lý khác nếu có, ví dụ chạy ` .\scripts\backup-db.ps1 -BackupDir 'E:\SeafoodBackups' -KeepDays 14 `. Chỉ cấp quyền đọc/ghi cho người phụ trách. Dùng thư mục riêng để quy tắc dọn không ảnh hưởng bản cần giữ lâu dài. Nếu dùng ổ rời, kiểm tra ổ đã kết nối và đúng ký tự ổ đĩa trước khi chạy.

- Tên bản hoàn tất là seafood-YYYYMMDD-HHMMSS-<SHA256>.dump, giờ Việt Nam. Log dùng UTC. Mỗi lần chạy thành công tạo một bản, gồm lược đồ, dữ liệu và cả ảnh lưu trong PostgreSQL. Định dạng custom đã nén.
- Cả hai script dùng cùng khóa .backup.lock và tệp tạm .partial. Sau khi pg_dump thành công, pg_restore đọc giải nén toàn bộ tệp, tính SHA-256 rồi mới công bố .dump. Tệp quá hạn chỉ được dọn sau bước này. Nếu ngắt đột ngột còn khóa, kiểm tra Task Scheduler và tiến trình backup trước khi dọn thư mục khóa trống và tệp tạm tương ứng.
- Mặc định giữ **hôm nay và 13 ngày lịch trước**, kể cả khi có nhiều lần chạy trong ngày. Ngày thứ 14 về trước được dọn theo tên. Ví dụ ngày 31/12 giữ từ 18/12 đến 31/12. Khi bỏ lỡ một đêm vẫn có thể có ít hơn 14 bản. Tệp khác mẫu, thư mục và liên kết được bỏ qua.
- SHA-256 giúp nhận biết hỏng hoặc thiếu dữ liệu. Tệp dump chứa thông tin khách, tài khoản và đơn hàng. Lưu thêm một bản mã hóa ở thiết bị riêng. Lưu riêng tệp .env và cấu hình vận hành ở nơi bảo mật. Không đưa dump hoặc .env lên Git hay thư mục public của web.

## 2. Task Scheduler trên Windows

Chạy lệnh dưới đây một lần trên máy chủ bằng tài khoản đang chạy Docker Desktop. Nếu Windows báo thiếu quyền tạo task, mở PowerShell với quyền quản trị của cùng tài khoản. Kiểm tra Windows đã đặt giờ Việt Nam. Chọn thực hiện bằng PowerShell **hoặc** giao diện, tránh đặt hai lịch.

```powershell
$root = (Get-Location).Path
$script = (Resolve-Path .\scripts\backup-db.ps1).Path
$dest = Join-Path $root 'backups\postgres'
$task = 'Seafood-Postgres-Nightly'
$exe = "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe"
$arguments = '-NoProfile -NonInteractive -File "{0}" -BackupDir "{1}" -KeepDays 14' -f $script, $dest
$action = New-ScheduledTaskAction -Execute $exe -Argument $arguments -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -Daily -At '23:30'
$principal = New-ScheduledTaskPrincipal -UserId ([Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -WakeToRun -MultipleInstances IgnoreNew -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 15) -ExecutionTimeLimit (New-TimeSpan -Hours 3)
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Principal $principal -Settings $settings
```

Để lưu sang ổ khác, thay $dest trước khi tạo lịch. Nếu task đã có tên này, mở Properties để sửa.

**Đặt bằng giao diện** trong taskschd.msc → Create Task:

1. **General** — đặt tên Seafood-Postgres-Nightly, chọn tài khoản đã chạy thử thành công và Run only when user is logged on. Khóa màn hình vẫn dùng được. Khi đăng xuất, Docker Desktop có thể dừng. Bật tùy chọn khởi động Docker Desktop sau đăng nhập.
2. **Triggers** → New → Daily, 23:30, lặp sau 1 ngày, Enabled.
3. **Actions** → Start a program. Program là đường dẫn powershell.exe ở trên. Add arguments là giá trị của $arguments. Start in là đường dẫn tuyệt đối của thư mục dự án, không kèm dấu nháy. Đặt dấu nháy quanh đường dẫn script và nơi lưu trong Add arguments.
4. **Conditions** → Wake the computer to run this task, nếu phần cứng hỗ trợ. Đảm bảo máy đang bật lúc sao lưu.
5. **Settings** → Run task as soon as possible after a scheduled start is missed. Thử lại sau 15 phút tối đa 3 lần. Chọn Do not start a new instance nếu đang có lần chạy khác.

**Xác minh** bằng nhấp phải → Run hoặc chạy:

```powershell
Start-ScheduledTask -TaskName 'Seafood-Postgres-Nightly'
Start-Sleep -Seconds 3
Get-ScheduledTask -TaskName 'Seafood-Postgres-Nightly' | Select-Object State
Get-ScheduledTaskInfo -TaskName 'Seafood-Postgres-Nightly' | Select-Object LastRunTime,LastTaskResult,NextRunTime
Get-Content .\backups\postgres\backup.log -Tail 5
```

Đợi trạng thái Ready, LastTaskResult bằng 0 và có dòng OK cùng tên tệp mới. Kiểm tra LastRunTime là lần vừa chạy. Nếu dùng ổ riêng, đọc backup.log ở ổ đó. Nếu báo thiếu docker.exe, kiểm tra PATH, chạy docker compose ps bằng đúng tài khoản tác vụ và kiểm tra dịch vụ db. Nếu bị chặn script, kiểm tra chính sách chạy script của máy. Các lỗi trước khi mở được thư mục đích chỉ hiện trong kết quả tác vụ.

## 3. Diễn tập khôi phục an toàn

Chạy hằng tháng hoặc sau khi thay đổi schema. Chỉ dùng tệp có nguồn gốc tin cậy. Chạy từ thư mục gốc, thay $dir nếu lưu nơi khác.

```powershell
$dir = Join-Path (Get-Location) 'backups\postgres'
$latest = Get-ChildItem -LiteralPath $dir -File -Filter 'seafood-*.dump' | Sort-Object Name -Descending | Select-Object -First 1
if (!$latest) { throw 'Chưa có bản sao' }
.\scripts\test-restore.ps1 -Archive $latest.FullName
```

Script kiểm tra SHA-256, tạo PostgreSQL 16 không mở cổng, không có mạng ngoài, khôi phục vào restore_test bằng một giao dịch rồi đọc số bảng, tài khoản, đơn, dòng kho, migration và ảnh nếu có. Container thử dùng bộ nhớ tạm, cần đủ RAM cho database sau giải nén. Tự dừng và xóa khi xong. Kết quả mong đợi là RESTORE OK. Đối chiếu số liệu với thời điểm sao lưu. Kiểm tra đọc archive hằng đêm chưa thay thế việc khôi phục thật.

## 4. Bản Bash dự phòng

Dùng Bash với GNU date, sha256sum và Docker Compose v2, ví dụ Git Bash trên Windows. Chỉ bật một lịch cho mỗi máy.

```bash
bash scripts/backup-db.sh
BACKUP_DIR=/mnt/backup/seafood KEEP_DAYS=14 bash scripts/backup-db.sh
```

Nếu dùng cron trên Linux cùng múi giờ Việt Nam, ví dụ khi dự án đặt ở /srv/seafood:

```cron
30 23 * * * BACKUP_DIR=/mnt/backup/seafood KEEP_DAYS=14 /bin/bash /srv/seafood/scripts/backup-db.sh
```

Tham khảo [PostgreSQL pg_dump](https://www.postgresql.org/docs/16/app-pgdump.html), [pg_restore](https://www.postgresql.org/docs/16/app-pgrestore.html), [Microsoft ScheduledTasks](https://learn.microsoft.com/en-us/powershell/module/scheduledtasks/new-scheduledtasksettingsset) và [Docker Compose exec](https://docs.docker.com/reference/cli/docker/compose/exec/).
