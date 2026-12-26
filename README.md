# ChatGram MERN
Social app starter: signup/login, profile photo, search users, friend requests, accept/reject, friends list and real-time private chat.

## Run
1. Install Node.js 18+ and start MongoDB.
2. Backend: `cd server`, copy `.env.example` to `.env`, set `MONGO_URI` and a long `JWT_SECRET`, then `npm install` and `npm run dev`.
3. Frontend: `cd client`, copy `.env.example` to `.env`, then `npm install` and `npm run dev`.
4. Open http://localhost:5173.

Profile photos are stored locally in `server/uploads` for development. Use cloud object storage for production. Configure `CLIENT_URL` and CORS for your deployed frontend.
