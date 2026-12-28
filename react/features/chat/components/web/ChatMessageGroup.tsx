import clsx from 'clsx';
import React from 'react';
import { makeStyles } from 'tss-react/mui';

import Avatar from '../../../base/avatar/components/Avatar';
import { VOICE_AGENT_PARTICIPANT_ICON } from '../../../base/participants/constants';
import { IMessage } from '../../types';

import ChatMessage from './ChatMessage';

interface IProps {

    /**
     * Additional CSS classes to apply to the root element.
     */
    className: string;

    editingMessage?: IMessage;

    /**
     * The messages to display as a group.
     */
    messages: Array<IMessage>;

    onCancelEdit?: () => void;

    /**
     * Callback invoked when the user wants to edit a message.
     */
    onEditMessage?: (message: IMessage) => void;
}

const useStyles = makeStyles()(theme => {
    return {
        messageGroup: {
            display: 'flex',
            flexDirection: 'column',
            listStyle: 'none',
            margin: 0,
            maxWidth: '100%',
            padding: 0,

            '&.remote, &.file': {
                maxWidth: 'calc(100% - 40px)' // 100% - avatar and margin
            }
        },

        groupContainer: {
            display: 'flex',

            '&.local': {
                justifyContent: 'flex-end',

                '& .avatar': {
                    display: 'none'
                }
            }
        },

        avatar: {
            margin: `${theme.spacing(1)} ${theme.spacing(2)} ${theme.spacing(3)} 0`,
            position: 'sticky',
            flexShrink: 0,
            top: 0
        }
    };
});


const ChatMessageGroup = ({ className = '', editingMessage, messages, onCancelEdit, onEditMessage }: IProps) => {
    const { classes } = useStyles();
    const messagesLength = messages.length;

    if (!messagesLength) {
        return null;
    }

    // The ID of a visitor is not the ID of a participant, so it is not used to look up an avatar.
    const avatarParticipantId = messages[0].isFromVisitor ? undefined : messages[0].participantId;

    return (
        <div className = { clsx(classes.groupContainer, className) }>
            <Avatar
                className = { clsx(classes.avatar, 'avatar') }
                participantId = { avatarParticipantId }
                size = { 32 }
                url = { messages[0].isFromAgent ? VOICE_AGENT_PARTICIPANT_ICON : undefined } />
            <ul
                className = { `${classes.messageGroup} chat-message-group ${className}` }
                role = 'list'>
                {messages.map((message, i) => (
                    <li key = { i }>
                        <ChatMessage
                            className = { className }
                            isEditing = { Boolean(editingMessage?.messageId)
                                && editingMessage?.messageId === message.messageId }
                            message = { message }
                            onCancelEdit = { onCancelEdit }
                            onEditMessage = { onEditMessage }
                            showDisplayName = { i === 0 }
                            showTimestamp = { i === messages.length - 1 } />
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default ChatMessageGroup;
