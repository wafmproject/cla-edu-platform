# LearnCode Deployment Guide

## Pre-Deployment Checklist

Before deploying LearnCode to production, ensure all items are completed:

- [x] All tests passing (30+ tests)
- [x] Database schema finalized
- [x] Environment variables configured
- [x] Landing page complete
- [x] Authentication working
- [x] Core features implemented
- [ ] Payment provider integrated
- [ ] SSL/TLS certificate configured
- [ ] Monitoring and logging set up
- [ ] Backup strategy defined

## Deployment Options

### Option 1: Manus Hosting (Recommended)

LearnCode is built on Manus and can be deployed directly through the platform.

**Steps:**
1. Create a checkpoint in the Management UI
2. Click the "Publish" button
3. Configure your domain (auto-generated or custom)
4. Enable SSL/TLS (automatic)
5. Monitor via Dashboard

**Benefits:**
- One-click deployment
- Automatic SSL/TLS
- Built-in monitoring
- Automatic backups
- Zero-downtime updates

### Option 2: Docker Deployment

Deploy LearnCode as a Docker container:

```dockerfile
FROM node:20-alpine

WORKDIR /app

COPY package.json pnpm-lock.yaml ./
RUN npm install -g pnpm && pnpm install --frozen-lockfile

COPY . .

RUN pnpm build

EXPOSE 3000

CMD ["pnpm", "start"]
```

**Build and run:**
```bash
docker build -t learncode:latest .
docker run -p 3000:3000 \
  -e DATABASE_URL="mysql://..." \
  -e JWT_SECRET="..." \
  learncode:latest
```

### Option 3: Traditional Hosting

Deploy to services like Railway, Render, or Heroku:

**Requirements:**
- Node.js 20+
- MySQL 8.0+
- 512MB RAM minimum
- 1GB storage

**Build steps:**
```bash
pnpm install
pnpm build
pnpm start
```

## Environment Configuration

### Required Variables

```env
# Database
DATABASE_URL=mysql://user:password@host:3306/database

# Authentication
JWT_SECRET=<generate-random-32-char-string>
VITE_APP_ID=<manus-oauth-app-id>
OAUTH_SERVER_URL=https://api.manus.im
VITE_OAUTH_PORTAL_URL=https://manus.im

# Optional: Payment Providers
STRIPE_SECRET_KEY=<stripe-key>
VITE_STRIPE_PUBLISHABLE_KEY=<stripe-key>
BENEFITPAY_API_KEY=<benefitpay-key>
```

### Generate JWT Secret

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

## Database Deployment

### MySQL Setup

1. Create database:
```sql
CREATE DATABASE learncode CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

2. Create user:
```sql
CREATE USER 'learncode'@'localhost' IDENTIFIED BY 'secure-password';
GRANT ALL PRIVILEGES ON learncode.* TO 'learncode'@'localhost';
FLUSH PRIVILEGES;
```

3. Run migrations:
```bash
DATABASE_URL="mysql://learncode:password@localhost/learncode" pnpm drizzle-kit migrate
```

4. Seed data (optional):
```bash
node seed-db.mjs
```

## Performance Optimization

### Caching Strategy

- Browser caching: 1 year for static assets
- API caching: 5 minutes for course data
- Database query caching: 10 minutes for leaderboard

### Database Optimization

```sql
-- Create indexes for common queries
CREATE INDEX idx_user_openid ON users(openId);
CREATE INDEX idx_course_category ON courses(category);
CREATE INDEX idx_lesson_course ON lessons(courseId);
CREATE INDEX idx_progress_user ON userProgress(userId);
CREATE INDEX idx_streak_user ON streaks(userId);
```

### CDN Configuration

- Serve static assets from CDN
- Cache images for 30 days
- Cache CSS/JS for 1 year with versioning

## Monitoring & Logging

### Application Monitoring

Track key metrics:
- Page load time
- API response time
- Error rate
- User sessions
- Course completion rate

### Error Tracking

```javascript
// Sentry integration example
import * as Sentry from "@sentry/react";

Sentry.init({
  dsn: "https://your-sentry-dsn@sentry.io/project-id",
  environment: process.env.NODE_ENV,
  tracesSampleRate: 0.1,
});
```

### Logging

- Server logs: `/var/log/learncode/server.log`
- Error logs: `/var/log/learncode/error.log`
- Access logs: `/var/log/learncode/access.log`

## Security Hardening

### SSL/TLS

- Enforce HTTPS only
- Use TLS 1.2+
- Enable HSTS header
- Certificate auto-renewal

### Headers

```javascript
// Security headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("X-XSS-Protection", "1; mode=block");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  next();
});
```

### Database Security

- Use strong passwords
- Enable SSL for database connections
- Regular backups
- Access control lists

### API Security

- Rate limiting: 100 requests/minute per IP
- CORS configuration: Allow only trusted origins
- Input validation: Sanitize all user input
- SQL injection prevention: Use parameterized queries

## Backup & Recovery

### Automated Backups

Daily backups at 2 AM UTC:
```bash
mysqldump -u learncode -p learncode > /backups/learncode-$(date +%Y%m%d).sql
```

### Restore from Backup

```bash
mysql -u learncode -p learncode < /backups/learncode-20260604.sql
```

### Backup Retention

- Daily: Keep 7 days
- Weekly: Keep 4 weeks
- Monthly: Keep 12 months

## Scaling Strategy

### Horizontal Scaling

1. Load balancer (Nginx/HAProxy)
2. Multiple app instances
3. Shared database
4. Redis cache layer

### Vertical Scaling

- Increase server RAM
- Upgrade CPU
- Optimize database queries
- Enable query caching

## Post-Deployment

### Verification

- [ ] Landing page loads
- [ ] OAuth login works
- [ ] Courses display correctly
- [ ] Code editor functions
- [ ] Leaderboard updates
- [ ] Streak tracking works
- [ ] Badges awarded
- [ ] All tests pass

### Monitoring

- Set up uptime monitoring
- Configure error alerts
- Track performance metrics
- Monitor database health

### Maintenance

- Weekly: Check error logs
- Monthly: Review performance metrics
- Quarterly: Security audit
- Annually: Penetration testing

## Rollback Procedure

If deployment fails:

1. Identify the issue
2. Revert to previous checkpoint
3. Fix the problem
4. Test thoroughly
5. Redeploy

## Support & Troubleshooting

### Common Issues

**Database Connection Error**
```bash
# Check connection string
echo $DATABASE_URL

# Test connection
mysql -u learncode -p -h host learncode
```

**High Memory Usage**
```bash
# Check Node process
ps aux | grep node

# Restart service
systemctl restart learncode
```

**Slow API Responses**
```bash
# Check database queries
EXPLAIN SELECT * FROM courses;

# Add indexes if needed
CREATE INDEX idx_name ON table(column);
```

## Contact & Support

For deployment issues, contact the development team or consult the Manus documentation.

---

**Last Updated**: June 2026
**Version**: 1.0.0
