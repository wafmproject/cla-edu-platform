import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";

const PROVIDER_LABELS: Record<string, string> = {
  stripe: "Stripe",
  paypal: "PayPal",
  paddle: "Paddle",
};

export default function PaymentSettings() {
  const utils = trpc.useUtils();
  const { data, isLoading, error } = trpc.paymentConfig.list.useQuery();

  const toggleMutation = trpc.paymentConfig.toggle.useMutation({
    onSuccess: () => {
      utils.paymentConfig.list.invalidate();
      toast.success("Payment provider updated");
    },
    onError: err => toast.error(err.message),
  });

  const setDefaultMutation = trpc.paymentConfig.setDefault.useMutation({
    onSuccess: () => {
      utils.paymentConfig.list.invalidate();
      toast.success("Default provider updated");
    },
    onError: err => toast.error(err.message),
  });

  if (isLoading) {
    return <div className="p-8 text-sm text-muted-foreground">Loading payment settings...</div>;
  }

  if (error) {
    return (
      <div className="p-8 text-sm text-destructive">
        {error.message.includes("FORBIDDEN") || error.data?.code === "FORBIDDEN"
          ? "Super admin access required to view payment settings."
          : `Failed to load: ${error.message}`}
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Payment Providers</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Turn on any combination of 1, 2, or all 3 payment gateways. Students will see checkout
          options for whichever ones are both enabled here and have real API credentials configured
          in the environment.
        </p>
      </div>

      <div className="space-y-4">
        {data?.providers.map(p => (
          <Card key={p.provider}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <div>
                <CardTitle className="flex items-center gap-2 text-lg">
                  {PROVIDER_LABELS[p.provider]}
                  {data.defaultProvider === p.provider && <Badge variant="secondary">Default</Badge>}
                </CardTitle>
                <CardDescription className="flex items-center gap-1.5 mt-1">
                  {p.hasCredentials ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-green-600" />
                      API credentials configured
                    </>
                  ) : (
                    <>
                      <XCircle className="w-3.5 h-3.5 text-muted-foreground" />
                      No API credentials set in environment
                    </>
                  )}
                </CardDescription>
              </div>
              <Switch
                checked={p.enabled}
                disabled={!p.hasCredentials || toggleMutation.isPending}
                onCheckedChange={checked => toggleMutation.mutate({ provider: p.provider as any, enabled: checked })}
              />
            </CardHeader>
            <CardContent>
              {!p.hasCredentials && (
                <p className="text-xs text-muted-foreground">
                  Set the required environment variables for {PROVIDER_LABELS[p.provider]} before enabling
                  (see .env.example).
                </p>
              )}
              {p.ready && data.defaultProvider !== p.provider && (
                <Button size="sm" variant="outline" onClick={() => setDefaultMutation.mutate({ provider: p.provider as any })}>
                  Make default
                </Button>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {data?.providers.every(p => !p.ready) && (
        <p className="text-sm text-amber-600 bg-amber-50 p-3 rounded-md">
          No payment provider is currently active — students won't be able to check out until at
          least one is enabled with valid credentials.
        </p>
      )}
    </div>
  );
}
