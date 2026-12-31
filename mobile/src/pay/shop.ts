// The App Store through RevenueCat, which also tells our server who bought what.
import Purchases, { INTRO_ELIGIBILITY_STATUS, PURCHASES_ERROR_CODE, type CustomerInfo, type PurchasesError, type PurchasesPackage } from "react-native-purchases";
import type { Plan } from "../../../web/src/account/words.ts";
import { applePurchases } from "./pass.ts";
import type { Shop } from "./pay.ts";
import { type Offer, trialDays } from "./words.ts";

/** Its answer can be one from earlier, when there is no connection, so its own date counts. */
const read = (info: CustomerInfo) => applePurchases(Object.values(info.subscriptionsByProductIdentifier), Date.parse(info.requestDate) / 1000);

export function revenueCat(apiKey: string): Shop {
  const packages = new Map<Plan, PurchasesPackage>();
  return {
    start(account, changed) {
      Purchases.configure({ apiKey, appUserID: account });
      Purchases.addCustomerInfoUpdateListener((info) => changed(read(info)));
    },
    async offers() {
      const { current } = await Purchases.getOfferings();
      const found: [Plan, PurchasesPackage | null | undefined][] = [["monthly", current?.monthly], ["yearly", current?.annual]];
      const sold = found.filter((f): f is [Plan, PurchasesPackage] => !!f[1]);
      // Without an answer no trial is promised. Apple's own sheet says what this person gets.
      const eligible = await Purchases.checkTrialOrIntroductoryPriceEligibility(sold.map(([, p]) => p.product.identifier)).catch(() => null);
      packages.clear();
      return sold.map(([plan, p]): Offer => {
        packages.set(plan, p);
        return { plan, price: p.product.priceString, trialDays: trialDays(p.product.introPrice, eligible?.[p.product.identifier]?.status === INTRO_ELIGIBILITY_STATUS.INTRO_ELIGIBILITY_STATUS_ELIGIBLE) };
      });
    },
    async buy(plan) {
      const wanted = packages.get(plan);
      if (!wanted) throw new Error(`No ${plan} plan`);
      try {
        return read((await Purchases.purchasePackage(wanted)).customerInfo);
      } catch (error) {
        const { code } = error as PurchasesError;
        if (code === PURCHASES_ERROR_CODE.PURCHASE_CANCELLED_ERROR) return "cancelled";
        if (code === PURCHASES_ERROR_CODE.PAYMENT_PENDING_ERROR) return "pending";
        throw error;
      }
    },
    restore: async () => read(await Purchases.restorePurchases()),
    move: async () => read((await Purchases.syncPurchasesForResult()).customerInfo),
    purchases: async () => read(await Purchases.getCustomerInfo()),
    async fresh() {
      // RevenueCat answers from memory for five minutes, and doesn't hear of a payment that was fixed meanwhile.
      await Purchases.invalidateCustomerInfoCache();
      return read(await Purchases.getCustomerInfo());
    },
    account: async () => ((await Purchases.isAnonymous()) ? null : Purchases.getAppUserID()),
    signIn: async (account) => read((await Purchases.logIn(account)).customerInfo),
    signOut: async () => read(await Purchases.logOut()),
  };
}
