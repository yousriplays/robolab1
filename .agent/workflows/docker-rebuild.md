---
description: How to rebuild and restart all Docker containers
---

To ensure your application is always running the latest version of your code, use the following commands.

### Standard Rebuild
This command will rebuild any changed containers and start them in the background. It is safe for most updates.

```powershell
docker-compose up -d --build
```

### Fresh Rebuild (Ignore Cache)
If you suspect the system is "stuck" on an old version (due to Docker caching), use this command to force a completely fresh build from scratch.

```powershell
docker-compose build --no-cache && docker-compose up -d
```

### Stop and Clean
To stop everything and remove any temporary files before starting fresh:

```powershell
docker-compose down && docker-compose up -d --build
```

> [!TIP]
> Always run these commands from the root directory of your project: `c:\Users\raisy\Desktop\robolab1 - Copy`
