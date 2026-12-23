import { DebouncedFunc, throttle } from 'lodash-es';
import React, { Component, RefObject } from 'react';
import AutoSizer from 'react-virtualized-auto-sizer';
import { ListOnScrollProps, VariableSizeList } from 'react-window';
import { scrollIntoView } from 'seamless-scroll-polyfill';

import { IMessageGroup, groupMessagesBySender } from '../../../base/util/messageGrouping';
import { MESSAGE_TYPE_LOCAL } from '../../constants';
import { IMessage } from '../../types';

import ChatConversationOuterList from './ChatConversationOuterList';
import NewMessagesButton from './NewMessagesButton';
import VirtualizedGroupRow, { IRowData, getGroupCacheKey } from './VirtualizedGroupRow';

const DEFAULT_GROUP_HEIGHT = 64;
const BOTTOM_SCROLL_THRESHOLD = 35;

interface IProps {

    /**
     * ID of the currently active chat search match, used to scroll the virtualized list to it.
     */
    activeSearchMatchId?: string;

    editingMessage?: IMessage;

    /**
     * Whether the message container is currently visible to the user.
     * Defaults to true when not provided.
     */
    isVisible?: boolean;

    messages: IMessage[];

    onCancelEdit?: () => void;

    /**
     * Callback invoked when the user wants to edit a message.
     */
    onEditMessage?: (message: IMessage) => void;
}

interface IState {

    /**
     * Id of the first message that arrived while scrolled up; the new-messages pill targets it.
     */
    firstUnreadMessageId: string | null;

    /**
     * Whether or not message container has received new messages.
     */
    hasNewMessages: boolean;

    /**
     * Whether or not scroll position is at the bottom of container.
     */
    isScrolledToBottom: boolean;
}

/**
 * Displays all received chat messages, grouped by sender, using a virtualized list.
 *
 * @augments Component
 */
export default class MessageContainer extends Component<IProps, IState> {
    /**
     * Component state used to decide when the hasNewMessages button to appear
     * and where to scroll when click on hasNewMessages button.
     */
    override state: IState = {
        firstUnreadMessageId: null,
        hasNewMessages: false,
        isScrolledToBottom: true
    };

    /**
     * Reference to the {@code VariableSizeList} instance.
     */
    _listRef: RefObject<VariableSizeList<IRowData>>;

    /**
     * Reference to the scrollable {@code #chatconversation} outer element.
     */
    _messageListRef: RefObject<HTMLDivElement>;

    /**
     * Whether the component has performed its initial scroll to the bottom.
     * Used to ensure we scroll on first visibility but preserve scroll position on subsequent tab switches.
     */
    _hasInitiallyScrolled: boolean;

    /**
     * Throttled scroll handler; typed as {@code DebouncedFunc} so unmount can cancel a pending trailing call.
     */
    _onChatScroll: DebouncedFunc<() => void>;

    /**
     * Cached grouped messages for the last seen {@code props.messages} array reference.
     */
    _cachedMessagesProp?: IMessage[];
    _cachedGroupedMessages: IMessageGroup<IMessage>[] = [];

    /**
     * Measured heights per group key, used by {@code VariableSizeList#itemSize}.
     */
    _groupHeights: Map<string, number> = new Map();

    static defaultProps = {
        isVisible: true,
        messages: [] as IMessage[]
    };

    /**
     * Initializes a new {@code MessageContainer} instance.
     *
     * @param {IProps} props - The React {@code Component} props to initialize
     * the new {@code MessageContainer} instance with.
     */
    constructor(props: IProps) {
        super(props);

        this._listRef = React.createRef<VariableSizeList<IRowData>>();
        this._messageListRef = React.createRef<HTMLDivElement>();
        this._hasInitiallyScrolled = false;

        // Bind event handlers so they are only bound once for every instance.
        this._getItemKey = this._getItemKey.bind(this);
        this._getItemSize = this._getItemSize.bind(this);
        this._onListScroll = this._onListScroll.bind(this);
        this._handleRowResize = this._handleRowResize.bind(this);
        this._onChatScroll = throttle(this._handleChatScroll.bind(this), 300, { leading: true });
        this._onGoToFirstUnreadMessage = this._onGoToFirstUnreadMessage.bind(this);
    }

    /**
     * Implements {@code Component#componentDidMount}.
     * When Component mount scroll message container to bottom.
     *
     * @inheritdoc
     */
    override componentDidMount() {
        // Only scroll on mount if the component is visible, since scrolling
        // does nothing on hidden (display: none) elements. If hidden,
        // componentDidUpdate will handle scrolling when the component first becomes visible.
        if (this.props.isVisible) {
            this._hasInitiallyScrolled = true;
            requestAnimationFrame(() => {
                this.scrollToElement(false, null);
            });
        }
    }

    /**
     * Implements {@code Component#componentDidUpdate}.
     * If the user receive a new message or the local user send a new message,
     * scroll automatically to the bottom if scroll position was at the bottom.
     * Otherwise update hasNewMessages from component state.
     *
     * @inheritdoc
     * @returns {void}
     */
    override componentDidUpdate(prevProps: IProps) {
        const newMessages = this._getAppendedMessages(prevProps.messages, this.props.messages);
        const hasLocalMessage = newMessages.some(message => message.messageType === MESSAGE_TYPE_LOCAL);

        if (newMessages.length > 0) {
            if (this.state.isScrolledToBottom || hasLocalMessage) {
                this.scrollToElement(false, null);
            } else {
                // eslint-disable-next-line react/no-did-update-set-state
                this.setState(prev => ({
                    firstUnreadMessageId: prev.hasNewMessages ? prev.firstUnreadMessageId : newMessages[0].messageId,
                    hasNewMessages: true
                }));
            }
        }

        // Scroll virtualized list to bring the active search match into view so ChatMessage can center it.
        if (this.props.activeSearchMatchId && this.props.activeSearchMatchId !== prevProps.activeSearchMatchId) {
            const matchGroupIndex = this._findGroupIndexByMessageId(this.props.activeSearchMatchId);

            if (matchGroupIndex >= 0) {
                this._listRef.current?.scrollToItem(matchGroupIndex, 'center');
            }
        }

        // If the component was mounted while hidden, initial scroll was skipped.
        // Scroll to the bottom the first time it becomes visible to show the latest messages.
        if (this.props.isVisible && !prevProps.isVisible && !this._hasInitiallyScrolled) {
            this._hasInitiallyScrolled = true;
            requestAnimationFrame(() => {
                this.scrollToElement(false, null);
            });
        }
    }

    /**
     * Implements React's {@link Component#componentWillUnmount()}. Invoked
     * immediately before this component is unmounted and destroyed.
     *
     * @inheritdoc
     */
    override componentWillUnmount() {
        // Drop any trailing throttled call so it does not setState or query the DOM post-unmount.
        this._onChatScroll.cancel();
    }

    /**
     * Implements {@code Component#render}.
     *
     * @inheritdoc
     */
    override render() {
        const groupedMessages = this._getMessagesGroupedBySender();
        const itemData: IRowData = {
            editingMessage: this.props.editingMessage,
            groupedMessages,
            onCancelEdit: this.props.onCancelEdit,
            onEditMessage: this.props.onEditMessage,
            onRowResize: this._handleRowResize
        };

        return (
            <div id = 'chat-conversation-container'>
                <AutoSizer
                    defaultHeight = { 400 }
                    defaultWidth = { 315 }>
                    {({ height, width }) => (
                        <VariableSizeList
                            estimatedItemSize = { DEFAULT_GROUP_HEIGHT }
                            height = { Math.max(0, height - 10) }
                            itemCount = { groupedMessages.length }
                            itemData = { itemData }
                            itemKey = { this._getItemKey }
                            itemSize = { this._getItemSize }
                            onScroll = { this._onListScroll }
                            outerElementType = { ChatConversationOuterList }
                            outerRef = { this._messageListRef }
                            overscanCount = { 5 }
                            ref = { this._listRef }
                            width = { width }>
                            { VirtualizedGroupRow }
                        </VariableSizeList>
                    )}
                </AutoSizer>

                { !this.state.isScrolledToBottom && this.state.hasNewMessages
                    && <NewMessagesButton
                        onGoToFirstUnreadMessage = { this._onGoToFirstUnreadMessage } /> }
            </div>
        );
    }

    /**
     * Automatically scrolls the displayed chat messages to bottom or to a specific element if it is provided.
     *
     * @param {boolean} withAnimation - Whether or not to show a scrolling animation.
     * @param {Element|null} element - Where to scroll.
     * @returns {void}
     */
    scrollToElement(withAnimation: boolean, element: Element | null) {
        if (element) {
            scrollIntoView(element, {
                behavior: withAnimation ? 'smooth' : 'auto',
                block: 'center'
            });

            return;
        }

        const groupedMessages = this._getMessagesGroupedBySender();

        if (groupedMessages.length > 0) {
            this._listRef.current?.scrollToItem(groupedMessages.length - 1, 'end');
        }
    }

    /**
     * Returns newly appended messages at the tail of {@code currMessages} compared to {@code prevMessages}.
     *
     * @param {IMessage[]} prevMessages - The previous messages array.
     * @param {IMessage[]} currMessages - The current messages array.
     * @private
     * @returns {IMessage[]}
     */
    _getAppendedMessages(prevMessages: IMessage[], currMessages: IMessage[]): IMessage[] {
        if (prevMessages === currMessages || currMessages.length === 0) {
            return [];
        }

        if (prevMessages.length === 0) {
            return currMessages;
        }

        const prevLastId = prevMessages[prevMessages.length - 1].messageId;

        if (currMessages[currMessages.length - 1].messageId === prevLastId) {
            return [];
        }

        for (let i = currMessages.length - 2; i >= 0; i--) {
            if (currMessages[i].messageId === prevLastId) {
                return currMessages.slice(i + 1);
            }
        }

        return currMessages;
    }

    /**
     * Returns the group index containing the given message ID, or -1 if not found.
     *
     * @param {string} messageId - The message ID to locate.
     * @private
     * @returns {number}
     */
    _findGroupIndexByMessageId(messageId: string): number {
        const groupedMessages = this._getMessagesGroupedBySender();

        return groupedMessages.findIndex(group =>
            group.messages.some(message => message.messageId === messageId));
    }

    /**
     * Returns the stable key for the virtualized group at {@code index}.
     *
     * @param {number} index - The group index.
     * @param {IRowData} data - The list item data.
     * @private
     * @returns {string}
     */
    _getItemKey(index: number, data: IRowData): string {
        return getGroupCacheKey(data.groupedMessages[index]) || String(index);
    }

    /**
     * Returns the cached height for the group at {@code index}.
     *
     * @param {number} index - The group index.
     * @private
     * @returns {number}
     */
    _getItemSize(index: number): number {
        const group = this._getMessagesGroupedBySender()[index];

        if (!group) {
            return DEFAULT_GROUP_HEIGHT;
        }

        return this._groupHeights.get(getGroupCacheKey(group)) ?? DEFAULT_GROUP_HEIGHT;
    }

    /**
     * Updates the cached height of a group when its rendered size changes.
     *
     * @param {number} index - The group index.
     * @param {string} key - The group cache key.
     * @param {number} height - The measured height in pixels.
     * @private
     * @returns {void}
     */
    _handleRowResize(index: number, key: string, height: number) {
        const prevHeight = this._groupHeights.get(key);

        if (prevHeight === undefined || Math.abs(prevHeight - height) > 0.5) {
            this._groupHeights.set(key, height);
            this._listRef.current?.resetAfterIndex(index, false);
        }
    }

    /**
     * Handles scroll events from {@code VariableSizeList} to track bottom state and unread pill dismissal.
     *
     * @param {ListOnScrollProps} _props - Scroll props from {@code react-window}.
     * @private
     * @returns {void}
     */
    _onListScroll(_props: ListOnScrollProps) {
        const container = this._messageListRef.current;

        if (container) {
            const atBottom = container.scrollHeight - container.scrollTop - container.clientHeight
                <= BOTTOM_SCROLL_THRESHOLD;

            if (atBottom && !this.state.isScrolledToBottom) {
                this.setState({
                    firstUnreadMessageId: null,
                    hasNewMessages: false,
                    isScrolledToBottom: true
                });
            } else if (!atBottom && this.state.isScrolledToBottom) {
                this.setState({ isScrolledToBottom: false });
            }
        }

        this._onChatScroll();
    }

    /**
     * Dismisses the new-messages pill once the first unread message has scrolled into view.
     *
     * @private
     * @returns {void}
     */
    _handleChatScroll() {
        const container = this._messageListRef.current;

        if (!this.state.hasNewMessages || !container) {
            return;
        }

        const firstUnreadMessage = this._findFirstUnreadMessage();

        // Keep the pill until the first unread message is rendered and its top edge is inside the viewport.
        if (!firstUnreadMessage
                || firstUnreadMessage.getBoundingClientRect().top >= container.getBoundingClientRect().bottom) {
            return;
        }

        this.setState({
            firstUnreadMessageId: null,
            hasNewMessages: false
        });
    }

    /**
     * Scrolls to the first unread message.
     *
     * @private
     * @returns {void}
     */
    _onGoToFirstUnreadMessage() {
        const element = this._findFirstUnreadMessage();

        if (element) {
            this.scrollToElement(true, element);

            return;
        }

        const { firstUnreadMessageId } = this.state;

        if (firstUnreadMessageId) {
            const groupIndex = this._findGroupIndexByMessageId(firstUnreadMessageId);

            if (groupIndex >= 0) {
                this._listRef.current?.scrollToItem(groupIndex, 'center');
            }
        }
    }

    /**
     * Returns the rendered element of the first unread message, or null if there is none.
     *
     * @private
     * @returns {Element|null}
     */
    _findFirstUnreadMessage(): Element | null {
        const { firstUnreadMessageId } = this.state;

        return firstUnreadMessageId
            ? this._messageListRef.current?.querySelector(`#${CSS.escape(firstUnreadMessageId)}`) ?? null
            : null;
    }

    /**
     * Returns a memoized array of message groups, where each group is an array of messages
     * grouped by the sender.
     *
     * @returns {Array<IMessageGroup<IMessage>>}
     */
    _getMessagesGroupedBySender(): IMessageGroup<IMessage>[] {
        if (this._cachedMessagesProp !== this.props.messages) {
            this._cachedMessagesProp = this.props.messages;
            this._cachedGroupedMessages = groupMessagesBySender(this.props.messages);
        }

        return this._cachedGroupedMessages;
    }
}
