import type { SupportClientMessage } from "@m5kdev/commons/modules/support/support-client.schema";
import { type ReactElement, useCallback, useRef } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useGuestSupport } from "../hooks/useGuestSupport";
import type { SupportOptions } from "../support.controller";
import { SUPPORT_LABELS, type SupportLabels } from "../support.labels";
import { SupportMessageBody } from "./SupportMessageBody";

export type {
  SupportAttachment,
  SupportCustomer,
  SupportSessionStorage,
} from "../support.controller";
export type { SupportLabels } from "../support.labels";

export type SupportChatProps = SupportOptions & {
  readonly labels?: Partial<SupportLabels>;
  readonly accentColor?: string;
};
export function SupportChat(props: SupportChatProps): ReactElement {
  return (
    <SupportChatSession
      key={JSON.stringify([props.apiUrl, props.product, props.scope])}
      {...props}
    />
  );
}
function SupportChatSession(props: SupportChatProps): ReactElement {
  const { controller, state, active } = useGuestSupport(props);
  const list = useRef<FlatList<SupportClientMessage>>(null);
  const follow = useRef(true);
  const labels = { ...SUPPORT_LABELS, ...props.labels };
  const visible = useCallback(
    (input: {
      readonly viewableItems: readonly {
        readonly isViewable: boolean;
        readonly item: SupportClientMessage;
      }[];
    }): void =>
      controller.markViewed(
        input.viewableItems.filter((item) => item.isViewable).map((item) => item.item.id)
      ),
    [controller]
  );
  const disabled = state.busy || !active || state.phase !== "ready";
  const action = (label: string, handler: () => void, unavailable = disabled): ReactElement => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={unavailable}
      onPress={handler}
      style={[styles.action, unavailable && styles.disabled]}
    >
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
  if (state.phase === "loading")
    return (
      <View style={styles.center}>
        <ActivityIndicator />
        <Text>{labels.loading}</Text>
      </View>
    );
  return (
    <View style={styles.container}>
      <View
        style={[
          styles.header,
          { borderTopWidth: 3, borderTopColor: props.accentColor ?? "#1c5f7c" },
        ]}
      >
        <Text style={styles.title}>{labels.title}</Text>
        {state.busy ? <ActivityIndicator accessibilityLabel={labels.loading} /> : null}
        {state.view !== "list"
          ? action(labels.conversations, () => controller.back())
          : action(labels.newConversation, () => controller.newConversation())}
      </View>
      {state.error ? (
        <View accessibilityRole="alert" style={styles.notice}>
          <Text>
            {state.error === "expired"
              ? labels.expired
              : state.error === "storage"
                ? labels.storageFailed
                : state.error === "rateLimited"
                  ? labels.rateLimited
                  : state.error === "file"
                    ? labels.fileFailed
                    : state.error === "invalidFile"
                      ? labels.invalidFile
                      : state.error === "rejected"
                        ? labels.rejected
                        : labels.failed}
          </Text>
          {state.error !== "expired"
            ? action(labels.retry, () => void controller.retry(), state.busy || !active)
            : action(
                labels.startNewHistory,
                () => void controller.startNewHistory(),
                state.busy || !active
              )}
          {state.error === "storage"
            ? action(
                labels.startNewHistory,
                () => void controller.startNewHistory(),
                state.busy || !active
              )
            : null}
        </View>
      ) : null}
      {state.view === "list" ? (
        <ScrollView style={styles.content}>
          {state.cases.length ? (
            state.cases.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                disabled={disabled}
                onPress={() => void controller.open(item.id)}
                style={styles.case}
              >
                <Text style={styles.caseTitle}>
                  {item.subject || item.preview || labels.newConversation}
                </Text>
                {item.unreadCount ? <Text>{item.unreadCount}</Text> : null}
              </Pressable>
            ))
          ) : (
            <Text style={styles.hint}>{labels.empty}</Text>
          )}
          {state.listCursor ? action(labels.moreRequests, () => void controller.moreCases()) : null}
        </ScrollView>
      ) : (
        <>
          {state.transcript ? (
            <>
              <View style={styles.toolbar}>
                {state.transcript.hasOlder
                  ? action(labels.older, () => void controller.older())
                  : null}
                {state.isHistory ? action(labels.latest, () => void controller.latest()) : null}
              </View>
              <FlatList
                ref={list}
                onContentSizeChange={() => {
                  if (follow.current && !state.isHistory)
                    list.current?.scrollToEnd({ animated: false });
                }}
                onScroll={(event) => {
                  const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
                  follow.current =
                    contentSize.height - contentOffset.y - layoutMeasurement.height < 80;
                }}
                testID="support-messages"
                data={state.transcript.messages}
                keyExtractor={(message) => message.id}
                onViewableItemsChanged={visible}
                viewabilityConfig={VIEWABILITY}
                style={styles.content}
                renderItem={({ item: message }) => (
                  <View
                    key={message.id}
                    style={[
                      styles.message,
                      message.authorKind === "user" ? styles.mine : styles.theirs,
                    ]}
                  >
                    <Text style={styles.author}>
                      {message.authorKind === "user"
                        ? labels.you
                        : message.authorKind === "ai"
                          ? labels.aiHandling
                          : message.authorKind === "system"
                            ? labels.system
                            : labels.humanHandling}
                    </Text>
                    <SupportMessageBody
                      message={message}
                      labels={labels}
                      open={(url) => void controller.openLink(url)}
                      download={(fileId) => void controller.download(fileId)}
                    />
                  </View>
                )}
              />
            </>
          ) : (
            <View style={styles.content}>
              <Text style={styles.hint}>{state.busy ? labels.loading : labels.empty}</Text>
            </View>
          )}
          {state.transcript ? (
            <View style={styles.toolbar}>
              <Text>
                {state.transcript.case.handling === "ai" ? labels.aiHandling : labels.humanHandling}
              </Text>
              {action(
                labels.human,
                () => void controller.human(),
                disabled || state.transcript.case.handling === "human"
              )}
            </View>
          ) : (
            <Text style={styles.hint}>{labels.deviceLocal}</Text>
          )}
          {(state.files[state.selectedId ?? "new"] ?? []).map((file) => (
            <View key={file.id} style={styles.toolbar}>
              <Text>{file.file.originalName}</Text>
              {action(
                labels.removeFile,
                () => controller.removeFile(file.id),
                disabled || state.hasPendingSend
              )}
            </View>
          ))}
          {props.pickAttachments && state.selectedId ? (
            <View style={styles.toolbar}>
              {action(
                labels.attach,
                () => void controller.pickFiles(),
                disabled || state.hasPendingSend
              )}
            </View>
          ) : null}
          {state.transcript?.feedback.eligible ? (
            <View style={styles.toolbar}>
              <Text>{labels.feedback}</Text>
              {FEEDBACK_SCORES.map((score, index) => (
                <Pressable
                  key={score}
                  accessibilityRole="button"
                  accessibilityLabel={[labels.unhappy, labels.neutral, labels.happy][index]}
                  accessibilityState={{ selected: state.transcript?.feedback.score === score }}
                  disabled={disabled}
                  onPress={() => void controller.rate(score)}
                  style={styles.action}
                >
                  <Text>{["🙁", "😐", "🙂"][index]}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <View style={styles.composer}>
            <TextInput
              multiline
              maxLength={20000}
              accessibilityLabel={labels.message}
              placeholder={labels.message}
              style={styles.input}
              value={state.drafts[state.selectedId ?? "new"] ?? ""}
              editable={state.phase === "ready" && active}
              onChangeText={(value) => controller.setDraft(value)}
            />
            {action(labels.send, () => void controller.send(), disabled)}
          </View>
        </>
      )}
      {state.availability?.replyExpectation ? (
        <Text style={styles.availability}>{state.availability.replyExpectation}</Text>
      ) : null}
    </View>
  );
}
const FEEDBACK_SCORES: readonly (-1 | 0 | 1)[] = [-1, 0, 1];
const VIEWABILITY = { itemVisiblePercentThreshold: 50, minimumViewTime: 300 };
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f6f8fa" },
  center: { flex: 1, justifyContent: "center", alignItems: "center", gap: 12 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: 16,
    backgroundColor: "#ffffff",
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#d8e0e5",
  },
  title: { fontSize: 22, fontWeight: "700", color: "#172a36" },
  action: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: "#e7edf1",
  },
  actionText: { color: "#173e52", fontWeight: "600", fontSize: 14 },
  disabled: { opacity: 0.45 },
  content: { flex: 1, padding: 16 },
  hint: { color: "#526575", padding: 16, lineHeight: 21, fontSize: 14 },
  case: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "#d8e0e5",
    paddingVertical: 18,
  },
  caseTitle: { fontSize: 16, color: "#172a36", lineHeight: 22 },
  message: { padding: 14, marginBottom: 12, borderRadius: 16, maxWidth: "94%", gap: 6 },
  mine: { alignSelf: "flex-end", backgroundColor: "#dcebf1" },
  theirs: { alignSelf: "flex-start", backgroundColor: "#ffffff" },
  author: { fontSize: 12, fontWeight: "600", color: "#526575" },
  toolbar: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  composer: {
    flexDirection: "row",
    gap: 8,
    padding: 12,
    backgroundColor: "#ffffff",
    alignItems: "flex-end",
  },
  input: {
    flex: 1,
    minHeight: 46,
    maxHeight: 140,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#c5d1d8",
    color: "#172a36",
    fontSize: 16,
  },
  notice: { padding: 12, backgroundColor: "#fff0d4", gap: 8 },
  availability: { paddingHorizontal: 16, paddingBottom: 8, color: "#526575", fontSize: 12 },
});
