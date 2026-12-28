import bcrypt from "bcrypt";

// Shared demo accounts, recreated with the in-memory data on every restart.
let users = [
  {
    id: 1,
    email: "admin",
    password: await bcrypt.hash("password", 10),
    role: "admin",
    cart: [],
  },
  {
    id: 2,
    email: "user@buykaro.demo",
    password: await bcrypt.hash("user123", 10),
    role: "user",
    cart: [],
  },
];
let idCount = users.reduce((max, user) => Math.max(max, user.id), 0) + 1;
export function increment() {
  idCount++; // Or use idCount++
}
export function incrementQuantity(itemObj) {
  itemObj++;
}
export function updateQuantity(item, quantity) {
  item.quantity = quantity;
}
export function deleteItem(itemId, user) {
  user.cart = user.cart.filter((item) => item.id != itemId);
}
export function emptyCart(user) {
  user.cart.length = 0;
}
export { users, idCount };

// users = [
//   {
//     id: Number,
//     email: String,
//     password: String, // bcrypt hash
//     role: "admin" | "user",
//     cart: [
//       {
//         id: Number,
//         name: String,
//         price: Number,
//         quantity: Number
//       }
//     ]
//   }
// ];
