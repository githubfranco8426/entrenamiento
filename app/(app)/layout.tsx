import { createClient } from "@/lib/supabase/server";
import { AppNav } from "@/components/app-nav";
import { AppHeader } from "@/components/app-header";
import { AppMobileNav } from "@/components/app-mobile-nav";
import { RestTimerProvider } from "@/components/workouts/rest-timer-context";
import { TrainingDock } from "@/components/workouts/training-dock";
import { ActiveWorkoutProvider } from "@/components/workouts/active-workout-context";
import { parseISO } from "date-fns";
import { shiftTypeForDate, SHIFT_TYPE_SHORT_LABELS } from "@/lib/utils/shift-pattern";
import { localCalendarDate } from "@/lib/utils/local-date";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: settings } = user
    ? await supabase.from("user_settings").select("shift_anchor_date").maybeSingle()
    : { data: null };
  const shiftLabel = settings?.shift_anchor_date
    ? SHIFT_TYPE_SHORT_LABELS[shiftTypeForDate(localCalendarDate(new Date()), parseISO(settings.shift_anchor_date))]
    : null;

  return (
    <ActiveWorkoutProvider userId={user?.id ?? ""} key={user?.id}>
      <RestTimerProvider userId={user?.id ?? ""}>
        <div className="flex min-h-full flex-1">
          <AppNav email={user?.email ?? null} shiftLabel={shiftLabel} />
          <div className="min-w-0 flex-1">
            <AppHeader shiftLabel={shiftLabel} />
            <main className="mx-auto w-full min-w-0 max-w-6xl px-4 pt-5 pb-[calc(12rem+env(safe-area-inset-bottom))] sm:px-6 lg:px-8 lg:py-9 lg:pb-10">{children}</main>
          </div>
          <AppMobileNav />
        </div>
        <TrainingDock />
      </RestTimerProvider>
    </ActiveWorkoutProvider>
  );
}
