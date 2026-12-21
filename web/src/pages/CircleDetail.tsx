import { Link, useParams } from "react-router";
import { ActiveView } from "@/components/circle/ActiveView";
import { CircleHeader } from "@/components/circle/CircleHeader";
import { CancelledView, CompletedView } from "@/components/circle/ClosedView";
import { FormingView } from "@/components/circle/FormingView";
import { PageMessage } from "@/components/PageMessage";
import { useCircle } from "@/hooks/useCircles";
import { useMe } from "@/hooks/useMe";
import { ApiError } from "@/lib/api";

const views = {
  forming: FormingView,
  active: ActiveView,
  completed: CompletedView,
  cancelled: CancelledView,
};

/** One page for a circle; its status picks the view, and your role shapes it. */
export function CircleDetailPage() {
  const { id = "" } = useParams();
  const circle = useCircle(id);
  const me = useMe().data;

  if (circle.isPending || !me) return <PageMessage>Loading this circle...</PageMessage>;
  if (circle.isError) {
    if (circle.error instanceof ApiError && circle.error.status === 404) {
      return (
        <PageMessage>
          This circle does not exist, or you are not in it.{" "}
          <Link to="/" className="font-semibold text-primary underline">
            Back to the dashboard
          </Link>
        </PageMessage>
      );
    }
    return (
      <PageMessage onRetry={() => void circle.refetch()}>
        We could not load this circle. Nothing was changed, and no money moved.
      </PageMessage>
    );
  }

  const View = views[circle.data.status];
  return (
    <div className="flex flex-col gap-6">
      <CircleHeader circle={circle.data} />
      <View circle={circle.data} meId={me.id} />
    </div>
  );
}
