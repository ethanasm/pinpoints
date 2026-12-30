import { Redirect } from "expo-router";
import Account from "../src/pay/account.tsx";
import { PAY } from "../src/pay/switch.ts";

// Anyone can open this address, also in a build that doesn't sell anything.
export default PAY ? Account : () => <Redirect href="/" />;
