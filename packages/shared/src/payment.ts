export const FEE_PAISE = 50000;
export const FEE_CURRENCY = "INR";

export type PaymentStatus = "pending" | "paid" | "waived";

export type PaymentRecord = {
  status: PaymentStatus;
  amountPaise: number;
  currency: string;
  idempotencyKey: string;
  eligibleEmitted: boolean;
};

export type ChargeConfirmation = {
  status: "succeeded" | "failed";
  amountPaise: number;
  currency: string;
  idempotencyKey: string;
  chargeId: string;
};

export type Charge = {
  id: string;
  idempotencyKey: string;
  amountPaise: number;
  currency: string;
  status: "succeeded";
};

export function paymentIdempotencyKey(applicationId: string): string {
  return `application:${applicationId}:fee`;
}

/** Gateway ledger: the same idempotency key never creates a second charge. */
export function recordCharge(
  existing: Charge | undefined,
  input: { id: string; idempotencyKey: string; amountPaise: number; currency: string },
): { charge: Charge; created: boolean } {
  if (existing) return { charge: existing, created: false };
  return {
    created: true,
    charge: {
      id: input.id,
      idempotencyKey: input.idempotencyKey,
      amountPaise: input.amountPaise,
      currency: input.currency,
      status: "succeeded",
    },
  };
}

export function applySuccessfulPayment(
  payment: PaymentRecord,
  confirmation: ChargeConfirmation,
): { payment: PaymentRecord; emitEligible: boolean } {
  if (confirmation.idempotencyKey !== payment.idempotencyKey) {
    throw new Error("idempotency key mismatch");
  }
  if (confirmation.currency !== payment.currency) {
    throw new Error("currency mismatch");
  }
  if (confirmation.amountPaise !== payment.amountPaise) {
    throw new Error("amount mismatch");
  }
  if (confirmation.status !== "succeeded") {
    throw new Error("payment not succeeded");
  }
  if (payment.status === "paid" || payment.status === "waived") {
    return { payment, emitEligible: false };
  }
  return {
    emitEligible: true,
    payment: { ...payment, status: "paid", eligibleEmitted: true },
  };
}

export function applyWaiver(payment: PaymentRecord, waiverCode: string): {
  payment: PaymentRecord;
  emitEligible: boolean;
} {
  if (waiverCode !== "SC-WAIVER") {
    throw new Error("waiver not approved");
  }
  if (payment.status === "paid" || payment.status === "waived") {
    return { payment, emitEligible: false };
  }
  return {
    emitEligible: true,
    payment: {
      ...payment,
      status: "waived",
      amountPaise: 0,
      eligibleEmitted: true,
    },
  };
}
