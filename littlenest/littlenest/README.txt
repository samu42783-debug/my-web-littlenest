LITTLE NEST - setup (Node 18+)
1. Upload this folder to your host (VPS, or cPanel "Setup Node.js App"). Startup file: server.js
2. Run: npm install      (only needed for emails)
3. Set environment variables (never share these):
   ADMIN_PASS=your-strong-password        <- change this first!
   ADMIN_EMAIL=you@gmail.com              (you get an email per order)
   SMTP_HOST=smtp.gmail.com  SMTP_PORT=587  SMTP_USER=you@gmail.com  SMTP_PASS=gmail-app-password
   MAIL_FROM="LittleNest <you@gmail.com>"
   SHIPPING=200  FREE_SHIPPING_ABOVE=5000  PORT=3000
4. Run: npm start       Shop = /   Admin = /admin
Data lives in data/db.json and photos in uploads/. Back both up regularly.
Use HTTPS (your host's SSL or a Cloudflare/nginx proxy) before going live.
