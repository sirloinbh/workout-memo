# Own-press test: set pointer coordinates (#692)

The first fix (#692) never changed the test file, and jsdom drops clientX on pointer events. The plain-area test now sets clientX by hand and moves 80px after the press, so it passes with capture on press (1.9.0) and after the first move (1.9.1).

Test: CI on 1.9.0; project-standards#1699 on 1.9.1.
