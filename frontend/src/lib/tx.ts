import { toast } from "sonner";
import { BaseError } from "viem";

export function txErrorMessage(err: unknown): string {
  if (err instanceof BaseError) {
    return err.shortMessage ?? err.message;
  }
  if (err instanceof Error) {
    if (err.message.includes("User rejected")) return "Transacción rechazada por el usuario.";
    return err.message;
  }
  return "Error desconocido";
}

export function notifyError(err: unknown): void {
  toast.error(txErrorMessage(err));
}

export function notifySuccess(msg: string): void {
  toast.success(msg);
}

export function notifyInfo(msg: string): void {
  toast.info(msg);
}
