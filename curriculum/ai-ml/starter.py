"""Practice inputs for a small learning problem. No third-party packages required."""
training = [(1, 0), (2, 0), (4, 1), (6, 1)]
test = [(0, 0), (3, 0), (5, 1), (8, 1)]


def predict(count, threshold):
    return int(count >= threshold)


if __name__ == "__main__":
    for threshold in range(1, 8):
        errors = sum(predict(x, threshold) != y for x, y in training)
        print(threshold, errors)
    # Select a threshold without inspecting test labels, then evaluate on test.
