"use client";

export function RevokeButton({
  deviceId,
  action,
}: {
  deviceId: string;
  action: (form: FormData) => Promise<void>;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm("Revoke this device? It will lose access at once."))
          e.preventDefault();
      }}
    >
      <input type="hidden" name="device_id" value={deviceId} />
      <button className="quiet" type="submit">
        Revoke
      </button>
    </form>
  );
}
