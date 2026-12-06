import type { SupportClientMessage } from "@m5kdev/commons/modules/support/support-client.schema";
import { type ReactElement, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { supportLink } from "../support.client";
import type { SupportLabels } from "../support.labels";

/** Deliberately small native Markdown surface: links and emphasis, never HTML or remote images. */
function MessageText({
  text,
  open,
}: {
  readonly text: string;
  readonly open: (url: string) => void;
}): ReactElement {
  const parts: ReactElement[] = [];
  const tokens = /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*/g;
  let offset = 0;
  for (const match of text.matchAll(tokens)) {
    if (match.index > offset)
      parts.push(<Text key={`text-${offset}`}>{text.slice(offset, match.index)}</Text>);
    if (match[2] && supportLink(match[2]))
      parts.push(
        <Text
          key={`link-${match.index}`}
          accessibilityRole="link"
          style={{ color: "#1c5f7c", textDecorationLine: "underline" }}
          onPress={() => open(match[2])}
        >
          {match[1]}
        </Text>
      );
    else
      parts.push(
        <Text key={`bold-${match.index}`} style={{ fontWeight: "700" }}>
          {match[3]}
        </Text>
      );
    offset = match.index + match[0].length;
  }
  parts.push(<Text key={`text-${offset}`}>{text.slice(offset)}</Text>);
  return (
    <Text selectable style={{ fontSize: 16, lineHeight: 23, color: "#172a36" }}>
      {parts}
    </Text>
  );
}
export function SupportMessageBody({
  message,
  labels,
  open,
  download,
}: {
  readonly message: SupportClientMessage;
  readonly labels: SupportLabels;
  readonly open: (url: string) => void;
  readonly download: (fileId: string) => void;
}): ReactElement {
  const [original, setOriginal] = useState(false);
  if (message.redactedAt) return <Text>{labels.removed}</Text>;
  const text = original ? message.body : (message.publishedBody ?? message.body);
  const linked = new Set(
    [...text.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g)].map((match) =>
      supportLink(match[2])
    )
  );
  return (
    <View style={{ gap: 8 }}>
      <MessageText text={text} open={open} />
      {message.publishedBody && message.publishedBody !== message.body ? (
        <Pressable accessibilityRole="button" onPress={() => setOriginal((value) => !value)}>
          <Text style={{ color: "#1c5f7c" }}>{original ? labels.published : labels.original}</Text>
        </Pressable>
      ) : null}
      {message.citations
        .filter((url) => supportLink(url) && !linked.has(supportLink(url)))
        .map((url) => (
          <Text
            key={url}
            accessibilityRole="link"
            onPress={() => open(url)}
            style={{ color: "#1c5f7c", textDecorationLine: "underline" }}
          >
            {labels.guide}
          </Text>
        ))}
      {message.attachmentIds.map((fileId) => (
        <Pressable accessibilityRole="button" key={fileId} onPress={() => download(fileId)}>
          <Text style={{ color: "#1c5f7c" }}>{labels.attachment}</Text>
        </Pressable>
      ))}
    </View>
  );
}
