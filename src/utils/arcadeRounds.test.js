import assert from "node:assert/strict";
import test from "node:test";
import { ARCADE_GROUPS } from "./labProgress.js";
import { games, boardState, newRound, showHint, takeTurn, undoTurn } from "./arcadeRounds.js";

function finish(engine, round) {
  while (!round.stars) {
    assert.ok(round.history.length < 50, "Board should have a finite solution");
    const view = boardState(engine,round);
    const next = takeTurn(engine,round,view.answer);
    assert.ok(!next.error);
    assert.equal(next.history.length,round.history.length + 1);
    round = next;
  }
  return round;
}

test("both levels of every arcade game support replay and alternate boards", () => {
  assert.deepEqual(Object.keys(games), ARCADE_GROUPS.structures);
  for (const [id, info] of Object.entries(games)) {
    for (const hard of [false,true]) {
      const engine = info.play(id,0,hard);
      const initial = boardState(engine,newRound());
      const completed = finish(engine,newRound());
      assert.equal(completed.stars,3);
      assert.equal(boardState(engine,completed).complete,true);
      assert.deepEqual(boardState(engine,completed,0),initial);
      const replay = info.play(id,0,hard);
      assert.deepEqual(boardState(replay,completed,1),boardState(engine,completed,1));
      assert.notDeepEqual(boardState(info.play(id,1,hard),newRound(1)),initial);
      assert.equal(showHint(completed),completed);
      assert.equal(takeTurn(engine,completed,initial.answer),completed);
      assert.equal(undoTurn(completed),completed);
    }
  }
});

test("mistakes and hints cost separate stars and survive an undo without changing the board", () => {
  for (const [id,info] of Object.entries(games)) {
    const engine = info.play(id,4,true);
    const start = newRound(4);
    const view = boardState(engine,start);
    const wrong = view.nodes.find(n => n.id !== view.answer);
    const corrected = takeTurn(engine,start,wrong.id);
    assert.ok(corrected.error.message);
    assert.deepEqual(boardState(engine,corrected),view);
    const advised = showHint(corrected);
    assert.equal(advised.error,null);
    assert.equal(showHint(advised),advised);
    const correct = takeTurn(engine,advised,view.answer);
    assert.equal(correct.hint,false);
    const undone = undoTurn(correct);
    assert.deepEqual(boardState(engine,undone),view);
    assert.equal(undone.mistakes,1);
    assert.equal(undone.hints,1);
    assert.equal(finish(engine,undone).stars,1);
    assert.equal(finish(engine,corrected).stars,2);
    assert.equal(finish(engine,showHint(start)).stars,2);
    assert.deepEqual(start,newRound(4));
  }
});
