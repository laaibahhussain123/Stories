import { generateVAPIDKeys } from "web-push";

const k = generateVAPIDKeys();
console.log("Add these to .env.local and to Vercel (Settings -> Environment Variables):\n");
console.log(`NEXT_PUBLIC_VAPID_PUBLIC_KEY=${k.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${k.privateKey}`);
console.log("\nThe private key is a secret. Never commit it or put it in browser code.");
