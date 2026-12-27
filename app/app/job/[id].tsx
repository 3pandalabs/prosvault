import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Alert, View } from "react-native";
import {
  Badge,
  Button,
  Card,
  Empty,
  ErrorText,
  Field,
  H1,
  H2,
  KV,
  Loading,
  P,
  Screen,
  StarPicker,
  Stars,
} from "../../src/components/ui";
import { PayNote } from "../../src/components/PayNote";
import { useAction, useLoader } from "../../src/hooks/useAsync";
import { acceptQuote, closeRequest, declineQuote, getRequest, leaveReview } from "../../src/lib/api";
import { budgetLabel, formatMinor, formatWhen, TIMING_LABEL } from "../../src/lib/format";
import { QUOTE_STATUS, REQUEST_STATUS } from "../../src/lib/labels";
import { colors } from "../../src/lib/theme";
import type { QuoteOnRequest } from "../../src/lib/types";

export default function JobDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const data = useLoader(() => getRequest(id), [id]);
  const act = useAction();

  if (data.loading && !data.data) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }
  if (!data.data) {
    return (
      <Screen>
        <ErrorText>{data.error ?? "Job not found."}</ErrorText>
      </Screen>
    );
  }

  const { request, quotes } = data.data;
  const st = REQUEST_STATUS[request.status];
  const budget = budgetLabel(request.budgetMinMinor, request.budgetMaxMinor, request.country);

  async function accept(q: QuoteOnRequest) {
    await act.run(() => acceptQuote(q.id));
    void data.reload();
  }
  async function decline(q: QuoteOnRequest) {
    await act.run(() => declineQuote(q.id));
    void data.reload();
  }
  function confirmClose() {
    Alert.alert("Close this job?", "Pros can no longer quote. You can't undo this.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Close job",
        style: "destructive",
        onPress: async () => {
          await act.run(() => closeRequest(request.id));
          void data.reload();
        },
      },
    ]);
  }

  return (
    <Screen refreshing={data.loading} onRefresh={() => void data.reload()}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <H1>{request.title}</H1>
        <Badge label={st.label} tone={st.tone} />
      </View>

      <Card>
        {request.description ? <P>{request.description}</P> : null}
        <KV k="Where" v={`${request.city}${request.area ? ` · ${request.area}` : ""}`} />
        <KV k="When" v={TIMING_LABEL[request.timing]} />
        {budget ? <KV k="Budget" v={budget} /> : null}
        <KV k="Posted" v={formatWhen(request.createdAt)} />
      </Card>

      {request.status === "open" ? (
        <Button title="Close job" variant="danger" icon="close-circle-outline" onPress={confirmClose} />
      ) : null}

      <ErrorText>{act.error}</ErrorText>

      {quotes.some((q) => q.status === "accepted") ? <PayNote /> : null}

      {request.status === "matched" || request.status === "closed" ? (
        <ReviewCard requestId={request.id} alreadyClosed={request.status === "closed"} onDone={() => void data.reload()} />
      ) : null}

      <H2>Quotes ({quotes.length})</H2>
      {quotes.length === 0 ? (
        <Empty icon="pricetag-outline" title="No quotes yet" body="Matching pros will send you quotes soon." />
      ) : null}
      {quotes.map((q) => {
        const qs = QUOTE_STATUS[q.status];
        return (
          <Card key={q.id}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                <H2>{q.businessName}</H2>
                {q.proVerified ? <Badge label="ID verified" tone="good" /> : null}
              </View>
              <Badge label={qs.label} tone={qs.tone} />
            </View>
            <Stars avg={q.rating.avg} count={q.rating.count} />
            <P style={{ color: colors.fg, fontWeight: "700", fontSize: 16 }}>
              {formatMinor(q.priceMinMinor, request.country)}
              {q.priceMaxMinor != null ? ` – ${formatMinor(q.priceMaxMinor, request.country)}` : ""}
            </P>
            {q.message ? <P muted>{q.message}</P> : null}
            <P muted>{formatWhen(q.createdAt)}</P>
            {request.status === "open" && q.status === "sent" ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                <Button title="Accept & hire" style={{ flex: 1 }} busy={act.busy} onPress={() => void accept(q)} />
                <Button title="Decline" variant="secondary" style={{ flex: 1 }} busy={act.busy} onPress={() => void decline(q)} />
              </View>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}

/** After a quote is accepted (request `matched`) the customer can rate the pro.
 * Leaving a review closes the request. Hidden once the request is already closed. */
function ReviewCard({ requestId, alreadyClosed, onDone }: { requestId: string; alreadyClosed: boolean; onDone: () => void }) {
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  const [done, setDone] = useState(false);
  const act = useAction();

  if (alreadyClosed || done) {
    return (
      <Card>
        <H2>Review</H2>
        <P muted>{done ? "Thanks for your review!" : "This job is closed."}</P>
      </Card>
    );
  }

  async function submit() {
    const ok = await act.run(() => leaveReview(requestId, { stars, comment: comment.trim() || undefined }));
    if (ok) {
      setDone(true);
      onDone();
    }
  }

  return (
    <Card>
      <H2>Rate the pro you hired</H2>
      <P muted>Leaving a review closes this job.</P>
      <StarPicker value={stars} onChange={setStars} />
      <Field label="Comment (optional)" value={comment} onChangeText={setComment} multiline maxLength={1000} />
      <ErrorText>{act.error}</ErrorText>
      <Button title="Submit review" onPress={submit} busy={act.busy} />
    </Card>
  );
}
