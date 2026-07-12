import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { CreditCard, Lock, CheckCircle } from "lucide-react";

export function PaymentPage() {
  const [paymentType, setPaymentType] = useState<"course" | "mentorship" | "subscription">("course");
  const [couponCode, setCouponCode] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState<any>(null);

  const createCheckout = trpc.stripe.createCheckoutSession.useMutation();
  const createMentorshipCheckout = trpc.stripe.createMentorshipCheckout.useMutation();
  const createSubscription = trpc.stripe.createSubscription.useMutation();
  const applyCoupon = trpc.stripe.applyCoupon.useMutation();
  const getSubscription = trpc.stripe.getSubscription.useQuery();

  const handleApplyCoupon = async () => {
    try {
      const result = await applyCoupon.mutateAsync({
        code: couponCode,
        amount: 29.99,
      });
      setAppliedCoupon(result);
    } catch (error) {
      alert("Invalid coupon code");
    }
  };

  const handleCheckout = async () => {
    const origin = window.location.origin;

    try {
      if (paymentType === "course") {
        const result = await createCheckout.mutateAsync({
          courseId: 1,
          courseName: "Advanced Python",
          coursePrice: 49.99,
          origin,
        });
        if (result.checkoutUrl) window.open(result.checkoutUrl, "_blank");
      } else if (paymentType === "mentorship") {
        const result = await createMentorshipCheckout.mutateAsync({
          mentorId: 1,
          sessionDuration: 60,
          hourlyRate: 50,
          origin,
        });
        if (result.checkoutUrl) window.open(result.checkoutUrl, "_blank");
      } else {
        const result = await createSubscription.mutateAsync({
          plan: "pro",
          origin,
        });
        if (result.checkoutUrl) window.open(result.checkoutUrl, "_blank");
      }
    } catch (error) {
      alert("Failed to create checkout session");
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-green-50 to-emerald-100 p-6">
      <div className="max-w-4xl mx-auto">
        <h1 className="text-4xl font-bold text-gray-900 mb-2">Secure Payment</h1>
        <p className="text-gray-600 mb-8">Complete your purchase securely with Stripe</p>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Payment Options */}
          <div className="lg:col-span-2">
            <Card className="p-8">
              <h2 className="text-2xl font-bold text-gray-900 mb-6">Select Payment Type</h2>

              <div className="space-y-4 mb-8">
                {[
                  { id: "course", name: "Course Purchase", price: "$49.99" },
                  { id: "mentorship", name: "Mentorship Session", price: "$50/hour" },
                  { id: "subscription", name: "Pro Subscription", price: "$29.99/month" },
                ].map((option) => (
                  <div
                    key={option.id}
                    onClick={() => setPaymentType(option.id as any)}
                    className={`p-4 border-2 rounded-lg cursor-pointer transition-all ${
                      paymentType === option.id
                        ? "border-green-600 bg-green-50"
                        : "border-gray-200 hover:border-gray-300"
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="font-semibold text-gray-900">{option.name}</p>
                      </div>
                      <p className="text-lg font-bold text-green-600">{option.price}</p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Coupon Code */}
              <div className="mb-8 p-4 bg-blue-50 rounded-lg">
                <label className="block text-sm font-medium text-gray-700 mb-2">Promo Code</label>
                <div className="flex gap-2">
                  <Input
                    placeholder="Enter coupon code"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    disabled={!!appliedCoupon}
                  />
                  <Button
                    onClick={handleApplyCoupon}
                    disabled={appliedCoupon !== null || applyCoupon.isPending}
                    variant="outline"
                  >
                    Apply
                  </Button>
                </div>
                {appliedCoupon && (
                  <div className="mt-2 p-2 bg-green-100 text-green-700 rounded text-sm">
                    ✓ Discount applied: {appliedCoupon.discount}% off
                  </div>
                )}
              </div>

              {/* Security Info */}
              <div className="p-4 bg-gray-50 rounded-lg flex items-start gap-3 mb-8">
                <Lock className="w-5 h-5 text-green-600 mt-0.5 flex-shrink-0" />
                <div>
                  <p className="font-semibold text-gray-900">Secure Payment</p>
                  <p className="text-sm text-gray-600">Your payment is protected by Stripe's industry-leading security.</p>
                </div>
              </div>

              {/* Checkout Button */}
              <Button
                onClick={handleCheckout}
                disabled={createCheckout.isPending || createMentorshipCheckout.isPending || createSubscription.isPending}
                className="w-full bg-green-600 hover:bg-green-700 text-white text-lg py-6"
              >
                <CreditCard className="w-5 h-5 mr-2" />
                {createCheckout.isPending || createMentorshipCheckout.isPending || createSubscription.isPending
                  ? "Processing..."
                  : "Proceed to Checkout"}
              </Button>
            </Card>
          </div>

          {/* Order Summary */}
          <div>
            <Card className="p-6 sticky top-6">
              <h3 className="text-xl font-bold text-gray-900 mb-6">Order Summary</h3>

              <div className="space-y-4 mb-6 pb-6 border-b border-gray-200">
                <div className="flex justify-between">
                  <span className="text-gray-600">Subtotal</span>
                  <span className="font-semibold text-gray-900">
                    {paymentType === "course"
                      ? "$49.99"
                      : paymentType === "mentorship"
                        ? "$50.00"
                        : "$29.99"}
                  </span>
                </div>
                {appliedCoupon && (
                  <div className="flex justify-between text-green-600">
                    <span>Discount ({appliedCoupon.discount}%)</span>
                    <span className="font-semibold">-${appliedCoupon.discountAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-gray-600">Tax</span>
                  <span className="font-semibold text-gray-900">$0.00</span>
                </div>
              </div>

              <div className="flex justify-between mb-6">
                <span className="text-lg font-bold text-gray-900">Total</span>
                <span className="text-2xl font-bold text-green-600">
                  ${appliedCoupon ? appliedCoupon.finalAmount.toFixed(2) : (paymentType === "course" ? "49.99" : paymentType === "mentorship" ? "50.00" : "29.99")}
                </span>
              </div>

              {/* Current Subscription */}
              {getSubscription.data && (
                <div className="p-4 bg-blue-50 rounded-lg">
                  <div className="flex items-center gap-2 mb-2">
                    <CheckCircle className="w-5 h-5 text-blue-600" />
                    <p className="font-semibold text-gray-900">Current Plan</p>
                  </div>
                  <p className="text-sm text-gray-600 mb-2">{getSubscription.data.plan} Plan</p>
                  <p className="text-xs text-gray-600">
                    Renews: {getSubscription.data.renewalDate ? new Date(getSubscription.data.renewalDate).toLocaleDateString() : "N/A"}
                  </p>
                </div>
              )}
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
