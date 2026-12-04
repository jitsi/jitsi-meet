import React, { Component } from 'react';
import { connect } from 'react-redux';

import { IReduxState, IStore } from '../../../app/types';
import { removeReaction } from '../../actions.any';
import { getReactions, isKnownReaction } from '../../functions.any';

interface IProps {

    /**
     * The emoji of the reaction, undefined for an unknown reaction.
     */
    _emoji?: string;

    /**
     * Index of the reaction in the queue.
     */
    index: number;

    /**
     * Reaction to be displayed.
     */
    reaction: string;

    /**
     * Removes reaction from redux state.
     */
    reactionRemove: Function;

    /**
     * Id of the reaction.
     */
    uid: string;
}

interface IState {

    /**
     * Index of CSS animation. Number between 0-20.
     */
    index: number;
}


/**
 * Used to display animated reactions.
 *
 * @returns {ReactElement}
 */
class ReactionEmoji extends Component<IProps, IState> {
    /**
     * Initializes a new {@code ReactionEmoji} instance.
     *
     * @param {IProps} props - The read-only React {@code Component} props with
     * which the new instance is to be initialized.
     */
    constructor(props: IProps) {
        super(props);

        this.state = {
            index: props.index % 21
        };
    }

    /**
     * Implements React Component's componentDidMount.
     *
     * @inheritdoc
     */
    override componentDidMount() {
        setTimeout(() => this.props.reactionRemove(this.props.uid), 5000);
    }

    /**
     * Implements React's {@link Component#render}.
     *
     * @inheritdoc
     */
    override render() {
        const { _emoji, uid } = this.props;
        const { index } = this.state;

        if (!_emoji) {
            return null;
        }

        return (
            <div
                className = { `reaction-emoji reaction-${index}` }
                id = { uid }>
                { _emoji }
            </div>
        );
    }
}

/**
 * Maps the reaction to its emoji.
 *
 * @param {IReduxState} state - The redux state.
 * @param {Object} ownProps - The component's own props.
 * @returns {Object}
 */
const mapStateToProps = (state: IReduxState, ownProps: { reaction: string; }) => {
    const reactions = getReactions(state);

    return {
        _emoji: isKnownReaction(reactions, ownProps.reaction) ? reactions[ownProps.reaction].emoji : undefined
    };
};

const mapDispatchToProps = (dispatch: IStore['dispatch']) => {
    return {
        reactionRemove: (uid: string) => dispatch(removeReaction(uid))
    };
};

export default connect(mapStateToProps, mapDispatchToProps)(ReactionEmoji);
