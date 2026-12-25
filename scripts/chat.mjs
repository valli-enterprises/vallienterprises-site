// Chat with the bot in the terminal. No Arattai or WhatsApp connection needed.
//   npm run chat
// Uses config/business.json and the products in DATA_DIR (or config/products.json when none are saved).
// Type "exit" to quit.
import { createInterface } from "node:readline";
import { readFileSync } from "node:fs";
import { handleMessage } from "../lib/bot.mjs";
import { blobStore, memoryStore } from "../lib/store.mjs";
import { listProducts } from "../lib/shop.mjs";

const business = JSON.parse(readFileSync(new URL("../config/business.json", import.meta.url)));
const shopUrl = process.env.SHOP_URL || "http://localhost:9000/shop.html";

// Products saved through the admin page, else the sample list.
let products = await listProducts(await blobStore());
if (!products.length) {
  products = JSON.parse(readFileSync(new URL("../config/products.json", import.meta.url)));
  console.log("(no saved products, using config/products.json)\n");
}

const store = memoryStore(); // chat sessions are not kept between runs
const notifyOwner = async (text) => console.log(`\n[owner alert]\n${text}\n`);
const rl = createInterface({ input: process.stdin, output: process.stdout, prompt: "you> " });
let n = 0;

console.log('Type a message as a customer, for example "hi". Type "exit" to quit.\n');
rl.prompt();
for await (const line of rl) {
  const text = line.trim();
  if (text === "exit") break;
  if (text) {
    const replies = await handleMessage({
      msg: { id: `local-${++n}`, from: "local-user", name: "Local Tester", type: "text", text },
      business,
      store,
      notifyOwner,
      products,
      shopUrl,
    });
    for (const r of replies) console.log(`\nbot> ${r}\n`);
  }
  rl.prompt();
}
rl.close();
