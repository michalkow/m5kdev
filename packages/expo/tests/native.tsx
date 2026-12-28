import React, { useEffect } from "react";
export const View = ({ children, ...props }) => (
  <div role={props.accessibilityRole} data-testid={props.testID}>
    {children}
  </div>
);
export const Text = ({ children, onPress, accessibilityLabel }) =>
  onPress ? (
    <button type="button" aria-label={accessibilityLabel} onClick={onPress}>
      {children}
    </button>
  ) : (
    <span>{children}</span>
  );
export const ScrollView = ({ children }) => <div>{children}</div>;
export const Pressable = ({ children, onPress, disabled, accessibilityLabel }) => (
  <button type="button" aria-label={accessibilityLabel} disabled={disabled} onClick={onPress}>
    {children}
  </button>
);
export const TextInput = ({ value, onChangeText, accessibilityLabel, editable = true }) => (
  <textarea
    aria-label={accessibilityLabel}
    value={value}
    disabled={!editable}
    onChange={(event) => onChangeText(event.target.value)}
  />
);
export const ActivityIndicator = () => <span role="status">Loading</span>;
export const StyleSheet = { create: (value) => value, hairlineWidth: 1 };
export const Linking = { openURL: jest.fn(async () => {}) };
export const AppState = {
  currentState: "active",
  addEventListener: jest.fn(() => ({ remove: jest.fn() })),
};
let visible: (ids: readonly string[]) => void = () => {};
export const showMessages = (ids: readonly string[]) => visible(ids);
export const FlatList = ({ data, renderItem, keyExtractor, onViewableItemsChanged, testID }) => {
  useEffect(() => {
    if (testID === "support-messages")
      visible = (ids) =>
        onViewableItemsChanged?.({
          viewableItems: data
            .filter((item) => ids.includes(item.id))
            .map((item) => ({ item, isViewable: true })),
        });
  }, [testID, data, onViewableItemsChanged]);
  return (
    <div>
      {data.map((item, index) => (
        <React.Fragment key={keyExtractor(item)}>{renderItem({ item, index })}</React.Fragment>
      ))}
    </div>
  );
};
